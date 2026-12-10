/* =========================================================================
   Neues Rezept einreichen

   Eine Funktion, vier Aufgaben (Feld "action"), alle nur mit Zugangscode:
     check     Code prüfen – die App fragt ihn ab, bevor jemand etwas eintippt
     import    Rezept von einer Webseite holen (schema.org/Recipe) und als
               Vorschlag fürs Formular zurückgeben; Pinterest über den Link
               des Pins zur Originalseite
     feedback  "Änderung vorschlagen" aus der Rezeptansicht: eine Datei je
               Vorschlag unter vorschlaege/ im Branch "vorschlaege" (nicht
               main – kein Deploy je Vorschlag), im Chat gemeinsam durchgehen
     (leer)    Einreichen: legt das Rezept als Pull Request im Repository an,
               auf Wunsch mit bis zu 4 Fotos (JPEG, in der App verkleinert),
               die im Chat abgetippt werden

   Eingereicht wird als Datei unter entwuerfe/, nicht unter recipes/. build.py
   liest nur recipes/, ein Entwurf erscheint also nie ungeprüft in der Sammlung,
   selbst wenn der Pull Request versehentlich gemergt würde.
   Überarbeitet und freigegeben wird im Chat: Format, Mengen, Tags, Nährwerte
   und ein neuer Bildprompt für Gemini.

   Umgebungsvariablen (nur im Netlify-Dashboard, nie im Repository):
     GITHUB_TOKEN   Fine-grained Token, nur dieses Repo, Contents + Pull
                    requests mit Lese- und Schreibrecht
     REZEPT_CODE    Zugangscode, den Einreichende kennen müssen
     GITHUB_REPO    optional, Standard mabro257/rezepteheft
   ========================================================================= */
import { createHash, timingSafeEqual } from "node:crypto";

export const config = { path: "/api/rezept-einreichen" };

const REPO = process.env.GITHUB_REPO || "mabro257/rezepteheft";
const CATEGORIES = ["Hauptspeise", "Vorspeise", "Beilage", "Backen", "Snack", "Dessert", "Zutat"];
// Netlify nimmt höchstens 6 MB je Aufruf an; Fotos brauchen den Großteil.
const MAX_BODY = 5_800_000;
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 2_500_000;
const MAX_PAGE = 3_000_000;

/* Dieselbe Rezept-ID wie in build.py (slugify), damit die App einen
   Entwurf wiedererkennt, sobald das fertige Rezept in der Sammlung steht. */
function slugify(text) {
  let t = String(text).toLowerCase();
  for (const [a, b] of [["ä", "ae"], ["ö", "oe"], ["ü", "ue"], ["ß", "ss"],
                        ["ı", "i"], ["ş", "s"], ["ç", "c"], ["ğ", "g"]]) t = t.split(a).join(b);
  t = t.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Steuerzeichen raus, Zeilen kürzen – der Text landet unverändert in Markdown.
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
const lines = (s, maxLines, maxLen) => String(s ?? "").split(/\r?\n/)
  .map(l => clean(l, maxLen).replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
  .filter(Boolean).slice(0, maxLines);

function sameCode(given, expected) {
  const a = createHash("sha256").update(String(given ?? "")).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

/* ---------- Import von Webseiten ---------- */

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  frac12: "½", frac14: "¼", frac34: "¾", deg: "°", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "„" };
const text = s => String(s ?? "")
  .replace(/<[^>]*>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
  .replace(/\s+/g, " ").trim();

/* Nur öffentliche Adressen – die Funktion soll nicht als Umweg ins
   Netlify-Innere oder auf lokale Geräte dienen. */
function publicUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")
      || /^(127|10|0)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.startsWith("[")) return null;
  return u;
}

/* Manche Shops (z. B. knuspr.de, hinter Cloudflare) lassen Anfragen aus
   Rechenzentren nicht durch und liefern statt der Seite eine Prüfseite
   („Just a moment…“). Vom Handy aus geht die Seite, von Netlify aus nicht –
   lokal getestet sah deshalb alles gut aus. Solche Antworten werden als
   „gesperrt“ erkannt, damit der Import auf das Internet Archive ausweicht. */
class Blocked extends Error {}
const isChallenge = html => /<title>\s*(Just a moment|Attention Required|Access denied|Bitte warten)|cf-chl|challenge-platform|captcha-delivery/i.test(html.slice(0, 20000));

async function fetchPage(url, timeout = 7000) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeout),
    headers: {
      // Viele Rezeptseiten sperren unbekannte Abrufer aus; mit Browserkennung
      // kommt dieselbe Seite, die auch das Handy bekäme.
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "de-DE,de;q=0.9,en;q=0.6",
    },
  });
  const html = (await res.text()).slice(0, MAX_PAGE);
  if ([401, 403, 429, 503].includes(res.status) || isChallenge(html)) throw new Blocked("blocked " + res.status);
  if (!res.ok) throw new Error("page " + res.status);
  return { html, url: res.url || url };
}

/* Letzter gespeicherter Stand der Seite im Internet Archive – nur für
   gesperrte Seiten, die Rezeptdaten ändern sich selten. */
async function fetchArchived(url) {
  const res = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(4000) });
  const snap = (await res.json().catch(() => ({})))?.archived_snapshots?.closest;
  if (!snap?.available || snap.status !== "200") return null;
  // "id_" liefert die Seite unverändert, ohne die Leiste des Archivs.
  const page = await fetchPage(`https://web.archive.org/web/${snap.timestamp}id_/${url}`, 8000);
  return { ...page, url };
}

function findRecipe(node) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n); if (r) return r; } return null; }
  const type = [].concat(node["@type"] || []).map(String);
  if (type.some(t => /recipe$/i.test(t))) return node;
  return findRecipe(node["@graph"]) || findRecipe(node.mainEntity);
}

function minutes(iso) {
  const m = String(iso || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return 0;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

function instructionLines(node, out = []) {
  if (!node) return out;
  if (typeof node === "string") {
    // Manche Seiten liefern alle Schritte als einen HTML-Block.
    node.split(/<\/p>|<\/li>|<br\s*\/?>|\n+/i).map(text).filter(Boolean).forEach(l => out.push(l));
    return out;
  }
  if (Array.isArray(node)) { node.forEach(n => instructionLines(n, out)); return out; }
  if (node.itemListElement) {
    // Abschnittsnamen wie "Für den Teig" bleiben als eigene Zeile stehen,
    // ein bloßes "Zubereitung" wäre doppelt.
    const name = text(node.name).replace(/:+$/, "");
    if (name && !/^(zubereitung|anleitung|instructions?)$/i.test(name)) out.push(`${name}:`);
    return instructionLines(node.itemListElement, out);
  }
  const t = text(node.text || node.name || "");
  if (t) out.push(t);
  return out;
}

function guessCategory(r) {
  const c = text([].concat(r.recipeCategory || []).join(" ") + " " + (r.name || "")).toLowerCase();
  if (/dessert|nachtisch|nachspeise|eis\b|pudding/.test(c)) return "Dessert";
  if (/kuchen|torte|brot|brötchen|gebäck|backen|muffin|cookie|keks/.test(c)) return "Backen";
  if (/vorspeise|starter|appetizer|suppe/.test(c)) return "Vorspeise";
  if (/snack|fingerfood/.test(c)) return "Snack";
  if (/sauce|soße|dip|dressing|pesto|gewürz/.test(c)) return "Zutat";
  return "Hauptspeise";
}

function recipeFromHtml(html) {
  const blocks = [...html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const [, raw] of blocks) {
    let data;
    try { data = JSON.parse(raw.trim()); } catch { continue; }
    const r = findRecipe(data);
    if (!r) continue;
    const yieldRaw = [].concat(r.recipeYield || []).map(String).join(" ");
    const servings = parseInt((yieldRaw.match(/\d+/) || [])[0], 10) || 0;
    const time = minutes(r.totalTime) || minutes(r.prepTime) + minutes(r.cookTime);
    const ingredients = [].concat(r.recipeIngredient || r.ingredients || []).map(text).filter(Boolean);
    const steps = instructionLines(r.recipeInstructions).filter(Boolean);
    if (!ingredients.length && !steps.length) continue;
    return {
      title: text(r.name).slice(0, 120),
      category: guessCategory(r),
      servings: servings > 0 && servings <= 24 ? servings : 0,
      time: time > 0 && time <= 1440 ? time : 0,
      ingredients: ingredients.slice(0, 80),
      steps: steps.slice(0, 40),
      author: text([].concat(r.author || [])[0]?.name || [].concat(r.author || [])[0] || ""),
    };
  }
  return null;
}

/* Ohne Rezeptdaten: Viele Blogs und Shop-Blogs (z. B. taemptaestic.de, ein
   Shopify-Blog) schreiben das Rezept nur als Fließtext – „Zutaten:“, eine
   Liste, „Zubereitung:“, die Schritte. Diesen Aufbau im Artikeltext suchen.
   Quelle ist zuerst schema.org Article.articleBody, sonst das <article>. */
const STEP_HEAD = /^(zubereitung|anleitung|so geht'?s|so wird'?s gemacht|und so geht'?s|schritt für schritt|instructions|method)\b[^\n]{0,40}$/i;
const INGREDIENT_HEAD = /^(zutaten|du brauchst|ihr braucht|einkaufsliste|ingredients)\b[^\n]{0,40}$/i;
// Ohne \b am Ende: Nach "Spaß" greift keine Wortgrenze (ß zählt nicht als Buchstabe).
const STOP_LINE = /^(pro-?tipp|tipp|hinweis|guten appetit|viel spa|ganz viel spa|lass es dir|teile |share|berichte)/i;
const GROUP_LINE = /^(marinade|sauce|soße|dressing|teig|füllung|topping|für (den|die|das))\b/i;
const NOISE = /[\p{Extended_Pictographic}️‍]/gu;

function articleSource(html) {
  for (const [, raw] of html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const nodes = [].concat(JSON.parse(raw.trim())).flatMap(n => [n, ...[].concat(n["@graph"] || [])]);
      const a = nodes.find(n => n && n.articleBody);
      if (a) return { title: a.headline || a.name || "", body: String(a.articleBody) };
    } catch {}
  }
  const art = html.match(/<article[\s\S]*?<\/article>/i);
  if (!art) return null;
  const body = art[0].replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|li|h[1-6]|div|tr)>|<br\s*\/?>/gi, "\n");
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  return { title: h1 ? h1[1] : "", body };
}

function recipeFromArticle(html) {
  const src = articleSource(html);
  if (!src) return null;
  const raw = src.body
    .replace(/<\/(p|li|h[1-6]|div)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    // Überschrift und Text in einer Zeile: "Zubereitung:1. Reis kochen" trennen
    .replace(/^(\s*(?:zubereitung|anleitung|zutaten)[^:\n]{0,30}:)\s*(?=\S)/gim, "$1\n")
    // "…Packungsanleitung.2. Karotten…" und "…schneiden3. Knoblauch…" –
    // nummerierte Schritte ohne Umbruch trennen
    .replace(/([^\d\s])\s*(?=\d{1,2}\.\s+[A-ZÄÖÜ])/g, "$1\n");
  const lines = raw.split(/\n/).map(l => text(l).replace(NOISE, "").replace(/\s+\)/g, ")").trim())
    .filter(l => l && !/^\d{1,2}\.?$/.test(l));   // Nummern, die allein in einer Zeile stehen
  const stepAt = lines.findIndex(l => STEP_HEAD.test(l.replace(/:$/, "")));
  if (stepAt < 1) return null;
  let start = lines.findIndex(l => INGREDIENT_HEAD.test(l.replace(/:$/, "")));
  start = start >= 0 && start < stepAt ? start + 1 : 0;
  const ingredients = lines.slice(start, stepAt)
    .filter(l => l.length <= 120 && !/:$/.test(l) && !GROUP_LINE.test(l))   // Gruppenüberschriften wie "Marinade (…)" raus
    .filter(l => /\d|prise|etwas|nach geschmack|optional|ein|eine|zwei|drei|hand|bund|block|stange|zehe|salz|pfeffer|öl/i.test(l))
    .map(l => l.replace(/^[-–•*]\s*/, ""));
  const steps = [];
  for (const l of lines.slice(stepAt + 1)) {
    if (STOP_LINE.test(l) || INGREDIENT_HEAD.test(l) || STEP_HEAD.test(l) || steps.length >= 25) break;
    // Kurze Zeile ohne Satzzeichen und ohne Verb nach den Schritten = Seitenrest
    // ("Knuspr-Küche", "Leckere Rezepte von Knuspr"); "Reis kochen" bleibt ein Schritt.
    if (steps.length && l.length <= 40 && !/[.!?;:,)]/.test(l) && !/(^|\s)[a-zäöüß]+en\b/.test(l)) break;
    steps.push(l.replace(/^\d{1,2}\.\s*/, ""));
  }
  if (ingredients.length < 2 || !steps.length) return null;
  const portions = src.body.match(/(\d+)\s*(portionen|personen)/i);
  let title = text(src.title).replace(NOISE, "").trim();
  // "TEMPEH WELLINGTON" → "Tempeh Wellington"
  if (title === title.toUpperCase()) title = title.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  return {
    title: title.slice(0, 120),
    category: guessCategory({ name: title }),
    servings: portions ? Math.min(24, +portions[1]) : 0,
    time: 0,
    ingredients: ingredients.slice(0, 80),
    steps: steps.slice(0, 40),
    author: "",
    fromText: true,
  };
}

/* Ein Pin ist meist nur ein Verweis. Die Originalseite steht im Seitencode –
   je nach Pinterest-Fassung an verschiedenen Stellen, deshalb mehrere Muster. */
function pinterestTarget(html) {
  const patterns = [
    /"link":"(https?:[^"]+)"/,
    /"sourceUrl":"(https?:[^"]+)"/,
    /<meta[^>]+property=["']og:see_also["'][^>]+content=["']([^"']+)["']/i,
    /<link[^>]+rel=["']alternate["'][^>]+href=["'](https?:\/\/(?!(?:[a-z]+\.)?pinterest\.)[^"']+)["']/i,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (!m) continue;
    const url = m[1].replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
    if (!/pinterest\.|pin\.it/i.test(new URL(url).hostname)) return url;
  }
  return null;
}

async function importRecipe(raw) {
  const u = publicUrl(raw);
  if (!u) return { ok: false, error: "url" };
  const host = u.hostname.replace(/^www\./, "");
  if (/(^|\.)instagram\.com$|(^|\.)tiktok\.com$|(^|\.)facebook\.com$/.test(host)) return { ok: false, error: "social", host };
  // Seite holen; ist sie für Rechenzentren gesperrt, den Stand im Archiv nehmen.
  const load = async href => {
    try { return await fetchPage(href); }
    catch (err) {
      if (!(err instanceof Blocked)) throw err;
      console.error("import gesperrt", href, err.message);
      const archived = await fetchArchived(href).catch(() => null);
      if (!archived) throw err;
      return { ...archived, archived: true };
    }
  };
  let target = u.href;
  try {
    let page = await load(target);
    if (/(^|\.)pinterest\.[a-z.]+$|^pin\.it$/.test(new URL(page.url).hostname.replace(/^www\./, "")) || /pin\.it$/.test(host)) {
      const pin = pinterestTarget(page.html);
      const t = pin && publicUrl(pin);
      if (!t) return { ok: false, error: "pin", host };
      target = t.href;
      page = await load(target);
    }
    const source = page.url;
    const sourceHost = new URL(source).hostname.replace(/^www\./, "");
    const recipe = recipeFromHtml(page.html) || recipeFromArticle(page.html);
    if (!recipe) return { ok: false, error: "none", host: sourceHost, source };
    return { ok: true, recipe: { ...recipe, source }, host: sourceHost, archived: !!page.archived };
  } catch (err) {
    console.error("import", target, err.message);
    const h = new URL(target).hostname.replace(/^www\./, "");
    return { ok: false, error: err instanceof Blocked ? "blocked" : "fetch", host: h, source: target };
  }
}

/* ---------- Einreichen als Pull Request ---------- */

async function gh(path, token, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "rezepteheft-einreichen",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${init.method || "GET"} ${path}: ${res.status} ${data.message || ""}`);
  return data;
}

function draftMarkdown(r, today) {
  const out = [
    `# ${r.title}`,
    "",
    `Status: Entwurf, eingereicht über die App am ${today}${r.from ? ` von ${r.from}` : ""}`,
    `Kategorie: ${r.category}`,
    r.servings ? `Portionen: ${r.servings}` : null,
    r.time ? `Zubereitungszeit: ${r.time}` : null,
    r.source ? `Quelle: ${r.source}` : null,
    r.imported ? `Übernommen von: ${r.imported}` : null,
    "",
    "> Offen vor der Freigabe:",
    r.photos.length ? "> - [ ] Fotos im Chat abtippen" : null,
    "> - [ ] Im Chat ins Rezeptformat überarbeiten (Zutatentabelle, Mengen in den Schritten, Tags, Nährwerte)",
    "> - [ ] Neuen Bildprompt für Gemini erstellen (Stil: UEBERGABE.md, Abschnitt Neue Rezepte aus der App)",
    `> - [ ] Bild ablegen als public/bilder/${r.id}.jpg`,
    "> - [ ] Datei nach recipes/ verschieben, Entwurf und Fotos löschen, build.py laufen lassen",
  ];
  if (r.photos.length) out.push("", "## Fotos (wie hochgeladen)", "", ...r.photos.map((_, i) => `![Foto ${i + 1}](${photoName(r.id, i)})`));
  if (r.ingredients.length) out.push("", "## 🛒 Zutaten (wie eingereicht)", "", ...r.ingredients.map(l => `- ${l}`));
  if (r.steps.length) out.push("", "## 👨‍🍳 Zubereitung (wie eingereicht)", "", ...r.steps.map((l, i) => `${i + 1}. ${l}`));
  if (r.tips.length) out.push("", "## 💡 Tipps (wie eingereicht)", "", ...r.tips.map(l => `- ${l}`));
  if (r.text) out.push("", "## Rezepttext (wie eingefügt)", "", "```text", r.text.replace(/```/g, "'''"), "```");
  if (r.note) out.push("", "## Anmerkung der einreichenden Person", "", r.note);
  return out.filter(l => l !== null).join("\n") + "\n";
}

/* ---------- Änderungsvorschläge ---------- */

const FEEDBACK_BRANCH = "vorschlaege";
const FEEDBACK_KINDS = ["Menge stimmt nicht", "Schritt ist unklar", "Zutat fehlt", "Tipp oder Idee", "Sonstiges"];

async function feedback(input, token) {
  const recipeId = String(input.recipeId ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 100);
  const r = {
    recipeId,
    title: clean(input.recipe, 120),
    kind: FEEDBACK_KINDS.includes(input.kind) ? input.kind : "Sonstiges",
    from: clean(input.from, 60),
    message: String(input.message ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, 4000),
  };
  if (!recipeId || r.message.length < 3) return json(422, { ok: false, error: "content" });

  const now = new Date();
  // Lesbar sortierbar: 2026-10-31_151802123_<rezept>.md (mit Millisekunden,
  // damit zwei Vorschläge zum selben Rezept nicht denselben Namen bekommen)
  const stamp = now.toISOString().slice(0, 23).replace("T", "_").replace(/[:.]/g, "");
  const body = [
    `# Vorschlag zu: ${r.title || recipeId}`,
    "",
    `Rezept-ID: ${recipeId}`,
    `Art: ${r.kind}`,
    `Von: ${r.from || "–"}`,
    `Eingegangen: ${now.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "Status: offen",
    "",
    r.message,
    "",
  ].join("\n");

  try {
    // Den Sammel-Branch beim ersten Vorschlag von main abzweigen.
    try { await gh(`/git/ref/heads/${FEEDBACK_BRANCH}`, token); }
    catch (err) {
      if (!/: 404\b/.test(err.message)) throw err;
      const main = await gh("/git/ref/heads/main", token);
      await gh("/git/refs", token, {
        method: "POST",
        body: JSON.stringify({ ref: `refs/heads/${FEEDBACK_BRANCH}`, sha: main.object.sha }),
      });
    }
    await gh(`/contents/vorschlaege/${stamp}_${recipeId}.md`, token, {
      method: "PUT",
      body: JSON.stringify({
        message: `Vorschlag zu ${r.title || recipeId}: ${r.kind}`,
        content: Buffer.from(body, "utf8").toString("base64"),
        branch: FEEDBACK_BRANCH,
      }),
    });
    return json(201, { ok: true });
  } catch (err) {
    console.error(err.message);
    return json(502, { ok: false, error: "github" });
  }
}

const photoName = (id, i) => `${id}-foto-${i + 1}.jpg`;

async function submit(input, token) {
  const title = clean(input.title, 120);
  const r = {
    title,
    id: slugify(title),
    category: CATEGORIES.includes(input.category) ? input.category : "Hauptspeise",
    servings: Math.min(24, Math.max(0, parseInt(input.servings, 10) || 0)),
    time: Math.min(1440, Math.max(0, parseInt(input.time, 10) || 0)),
    source: clean(input.source, 300),
    imported: input.imported ? clean(input.imported, 120) : "",
    from: clean(input.from, 60),
    note: clean(input.note, 1000),
    ingredients: lines(input.ingredients, 80, 200),
    steps: lines(input.steps, 40, 1200),
    tips: lines(input.tips, 20, 600),
    // Frei eingefügter Text (z. B. aus Instagram), wird erst im Chat zerlegt.
    text: String(input.text ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, 15000),
    // Fotos eines Rezepts (Kochbuch, Zettel). Nur JPEG, wie es die App liefert.
    photos: [].concat(input.photos || []).slice(0, MAX_PHOTOS)
      .map(p => Buffer.from(String(p).replace(/^data:image\/jpeg;base64,/, ""), "base64"))
      .filter(b => b.length > 1000 && b.length <= MAX_PHOTO_BYTES && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff),
  };
  if (title.length < 3 || !r.id) return json(422, { ok: false, error: "title" });
  if (input.photos?.length && r.photos.length !== Math.min(input.photos.length, MAX_PHOTOS)) return json(422, { ok: false, error: "photo" });
  if (!r.photos.length && r.text.length < 20 && (!r.ingredients.length || !r.steps.length)) return json(422, { ok: false, error: "content" });

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const stamp = now.toISOString().replace(/\D/g, "").slice(0, 14);
  const branch = `entwurf/${r.id.slice(0, 60)}-${stamp}`;
  const path = `entwuerfe/${r.id}.md`;

  try {
    const main = await gh("/git/ref/heads/main", token);
    await gh("/git/refs", token, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: main.object.sha }),
    });
    await gh(`/contents/${encodeURI(path)}`, token, {
      method: "PUT",
      body: JSON.stringify({
        message: `Entwurf: ${r.title}`,
        content: Buffer.from(draftMarkdown(r, today), "utf8").toString("base64"),
        branch,
      }),
    });
    for (const [i, photo] of r.photos.entries()) {
      await gh(`/contents/entwuerfe/${photoName(r.id, i)}`, token, {
        method: "PUT",
        body: JSON.stringify({ message: `Entwurf: ${r.title}, Foto ${i + 1}`, content: photo.toString("base64"), branch }),
      });
    }
    const pr = await gh("/pulls", token, {
      method: "POST",
      body: JSON.stringify({
        title: `Neues Rezept: ${r.title}`,
        head: branch,
        base: "main",
        body: [
          `Eingereicht über die App am ${today}${r.from ? ` von ${r.from}` : ""}`
            + (r.imported ? `, übernommen von ${r.imported}.` : r.photos.length ? `, als Foto (${r.photos.length}).`
              : r.text ? ", als eingefügter Text." : ", selbst geschrieben."),
          "",
          "Wird im Chat überarbeitet, nicht per API. Vor dem Merge:",
          ...(r.photos.length ? ["- [ ] Fotos abtippen"] : []),
          "- [ ] Ins Rezeptformat überarbeiten und nach `recipes/` verschieben",
          "- [ ] **Neuen Bildprompt für Gemini erstellen**",
          `- [ ] Bild als \`public/bilder/${r.id}.jpg\` ablegen`,
          "- [ ] `build.py` ohne Hinweise, Freigabe durch Marcel",
        ].join("\n"),
      }),
    });
    return json(201, { ok: true, id: r.id, pr: pr.number });
  } catch (err) {
    console.error(err.message);
    return json(502, { ok: false, error: "github" });
  }
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "method" });

  const token = process.env.GITHUB_TOKEN;
  const code = process.env.REZEPT_CODE;
  if (!token || !code) return json(503, { ok: false, error: "setup" });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { ok: false, error: "too-large" });
  let input;
  try { input = JSON.parse(raw); } catch { return json(400, { ok: false, error: "json" }); }

  // Spam-Falle wie beim Feedback-Formular: unsichtbares Feld, Bots füllen es.
  if (input.website) return json(200, { ok: true });
  if (!sameCode(input.code, code)) return json(403, { ok: false, error: "code" });

  if (input.action === "check") return json(200, { ok: true });
  if (input.action === "import") return json(200, await importRecipe(input.url));
  if (input.action === "feedback") return feedback(input, token);
  return submit(input, token);
};
