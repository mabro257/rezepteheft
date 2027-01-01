/* Einmalig: Schlüsselpaar für die Erinnerungen erzeugen.

     node werkzeuge/erinnerung-einrichten.mjs

   Trägt den öffentlichen Schlüssel in public/assets/config.js und die Prüfsumme
   in supabase/erinnerung.sql ein. Der geheime Schlüssel kommt nur in die
   Zwischenablage und wird weder angezeigt noch gespeichert. Er gehört bei
   Netlify in die Umgebungsvariable ERINNERUNG_KEY.

   Mit --neu entsteht ein neues Paar. Dann Netlify und Supabase aktualisieren;
   auf jedem Gerät muss die Erinnerung neu eingeschaltet werden. */

import { createHash, generateKeyPairSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const file = p => new URL("../" + p, import.meta.url);
const configFile = file("public/assets/config.js"), sqlFile = file("supabase/erinnerung.sql");
const config = readFileSync(configFile, "utf8"), sql = readFileSync(sqlFile, "utf8");

const PUSH = /push: "[^"]*"/, HASH = /\(hash\) values \('[^']*'\)/;
if (!PUSH.test(config) || !HASH.test(sql)) throw new Error("Die Stellen zum Eintragen fehlen in config.js oder erinnerung.sql.");
if (!/push: ""/.test(config) && !process.argv.includes("--neu")) {
  console.log("Es gibt schon einen Schlüssel. Mit --neu entsteht ein neuer, dann müssen alle Geräte die Erinnerung neu einschalten.");
  process.exit(1);
}

const { d, x, y } = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
const [cmd, ...args] = { win32: ["clip"], darwin: ["pbcopy"] }[process.platform] || ["xclip", "-selection", "clipboard"];
const copied = spawnSync(cmd, args, { input: d });
if (copied.error || copied.status) {
  console.log("Die Zwischenablage ist nicht erreichbar. Es wurde nichts geändert.");
  process.exit(1);
}
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]).toString("base64url");
writeFileSync(configFile, config.replace(PUSH, `push: "${publicKey}"`));
writeFileSync(sqlFile, sql.replace(HASH, `(hash) values ('${createHash("sha256").update(d).digest("hex")}')`));
console.log(`Der geheime Schlüssel ist in der Zwischenablage.
Jetzt bei Netlify unter Environment variables als ERINNERUNG_KEY einfügen und speichern.
Den Schlüssel nirgends sonst ablegen und nicht weitergeben.`);
