/* Erinnerung an die Vorbereitung.

   Läuft stündlich (Netlify Scheduled Function, von außen nicht aufrufbar).
   Supabase nennt die Geräte, deren Uhrzeit erreicht ist, samt geplanter
   Mahlzeiten (supabase/erinnerung.sql). Steht heute etwas an, geht eine
   verschlüsselte Push-Nachricht ans Gerät (Web Push, RFC 8291 und 8292).

   Umgebungsvariable ERINNERUNG_KEY: geheimer Schlüssel. Er unterschreibt die
   Nachrichten und weist die Funktion gegenüber Supabase aus. Erzeugt von
   werkzeuge/erinnerung-einrichten.mjs. Fehlt er, passiert nichts. */

import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

export const config = { schedule: "0 * * * *" };

const b64 = b => Buffer.from(b).toString("base64url");
const raw = s => Buffer.from(s, "base64url");

/* Nur die Push-Dienste der Browser, keine beliebigen Adressen. */
const PUSH_HOST = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export function allowed(endpoint) {
  try { const u = new URL(endpoint); return u.protocol === "https:" && !u.port && PUSH_HOST.test(u.hostname); } catch { return false; }
}

/* Inhalt für genau dieses Gerät verschlüsseln. fixed: nur für den Test. */
export function encrypt(text, p256dh, auth, fixed = {}) {
  const ec = createECDH("prime256v1");
  if (fixed.key) ec.setPrivateKey(fixed.key); else ec.generateKeys();
  const own = ec.getPublicKey(), theirs = raw(p256dh), salt = fixed.salt || randomBytes(16);
  const hkdf = (key, s, info, n) => Buffer.from(hkdfSync("sha256", key, s, info, n));
  const ikm = hkdf(ec.computeSecret(theirs), raw(auth), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, own]), 32);
  const cipher = createCipheriv("aes-128-gcm", hkdf(ikm, salt, "Content-Encoding: aes128gcm\0", 16), hkdf(ikm, salt, "Content-Encoding: nonce\0", 12));
  const head = Buffer.alloc(5);
  head.writeUInt32BE(4096, 0);
  head[4] = own.length;
  return Buffer.concat([salt, head, own, cipher.update(Buffer.from(text + "\x02")), cipher.final(), cipher.getAuthTag()]);
}

/* Ausweis gegenüber dem Push-Dienst, zwölf Stunden gültig. */
export function vapid(endpoint, secret, publicKey, site) {
  const p = raw(publicKey);
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: secret, x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)) } });
  const body = [{ typ: "JWT", alg: "ES256" }, { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: site }]
    .map(x => b64(JSON.stringify(x))).join(".");
  return `vapid t=${body}.${b64(sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }))}, k=${publicKey}`;
}

/* ---------- Was heute ansteht: gleiche Regeln wie leadParts() und preps() in app.js ---------- */
const LEAD_WHEN = /(?:am besten )?((\d+) Tage? vorher|am (?:Vortag|Vorabend)) /i;
const DAY = 864e5;
const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

export function tasksFor(meals, recipes, today) {
  const out = [], now = Date.parse(today);
  (Array.isArray(meals) ? meals : []).forEach(m => {
    const day = /^\d{4}-\d\d-\d\d$/.test(m?.day) ? Math.round((Date.parse(m.day) - now) / DAY) : NaN;
    if (!(day >= 0) || m.step === 2 || !Array.isArray(m.items)) return;
    m.items.forEach(i => {
      const r = recipes.get(i?.id);
      if (!r?.lead || (Array.isArray(m.done) && m.done.includes(i.id))) return;
      const x = r.lead.match(LEAD_WHEN), before = x ? Number(x[2]) || 1 : 0;
      if (day - before > 0) return;
      const when = day === 0 ? "" : day === 1 ? " (für morgen)" : ` (für ${WEEKDAYS[new Date(Date.parse(m.day)).getUTCDay()]})`;
      out.push(`${r.title}: ${(x ? r.lead.replace(x[0], "") : r.lead).replace(/^Mindestens/, "mindestens")}${when}`);
    });
  });
  return out;
}

export default async () => {
  const secret = process.env.ERINNERUNG_KEY, site = process.env.URL;
  if (!secret || !site) return console.log("Erinnerung ist nicht eingerichtet.");
  const js = await (await fetch(`${site}/assets/config.js`)).text();
  const value = name => js.match(new RegExp(`\\b${name}:\\s*"([^"]*)"`))?.[1];
  const url = value("url"), key = value("key"), publicKey = value("push");
  if (!url || !key || !publicKey) return console.log("In config.js fehlen Angaben.");

  const rpc = async (name, body) => {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ p_key: secret, ...body }),
    });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return res.status === 204 ? null : res.json();
  };
  const due = await rpc("due_reminders", {});
  if (!due.length) return;
  const recipes = new Map((await (await fetch(`${site}/data/recipes.json`)).json()).map(r => [r.id, r]));
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

  const results = await Promise.allSettled(due.map(async d => {
    const tasks = tasksFor(d.meals, recipes, today);
    if (!tasks.length) return "nichts zu tun";
    if (!allowed(d.endpoint)) return rpc("drop_reminder", { p_endpoint: d.endpoint }).then(() => "entfernt");
    const body = tasks.slice(0, 5).join("\n") + (tasks.length > 5 ? `\nund ${tasks.length - 5} weitere` : "");
    const res = await fetch(d.endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: vapid(d.endpoint, secret, publicKey, site), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "28800", Urgency: "high" },
      body: encrypt(JSON.stringify({ title: "Heute vorbereiten", body }), d.p256dh, d.auth),
    });
    // Abgemeldet oder App gelöscht: Gerät vergessen.
    if (res.status === 404 || res.status === 410) return rpc("drop_reminder", { p_endpoint: d.endpoint }).then(() => "entfernt");
    return res.ok ? "gesendet" : `Push-Dienst ${res.status}`;
  }));
  console.log(results.map(x => x.value || x.reason?.message).join(", "));
};
