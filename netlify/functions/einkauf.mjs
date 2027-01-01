/* Einkauf für den ganzen Essensplan.

   Bring! kann nur einzelne Rezeptseiten einlesen, keine Listen. Diese Funktion
   gibt deshalb mehrere geplante Rezepte als EINE Rezeptseite mit schema.org-
   Auszeichnung aus:

     /einkauf/<rezept-id>_<portionen>~<rezept-id>_<portionen>~ohne_salz_olivenoel

   "ohne" ist freiwillig und nennt, was immer im Haus ist. In der Adresse stehen
   nur Rezepte, Portionen und diese Zutaten. Gespeichert wird nichts; die
   Zutaten kommen aus der veröffentlichten data/recipes.json. */

export const config = { path: "/einkauf/:liste" };

const MAX_RECIPES = 40;
const NO_QUANTITY = new Set(["nach Bedarf", "nach Geschmack", "nach Belieben", "etwas", "optional", ""]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function parseList(raw) {
  return String(raw || "").split("~").slice(0, MAX_RECIPES).map(part => {
    const m = /^([a-z0-9-]{1,120})_(\d{1,2})$/.exec(part);
    return m && { id: m[1], servings: Math.min(24, Math.max(1, Number(m[2]))) };
  }).filter(Boolean);
}

/* "ohne_salz_olivenoel" – gleiche Schreibweise wie homeKey() in app.js. */
export function parseHome(raw) {
  const part = String(raw || "").split("~").find(p => /^ohne(_[a-z]{1,40})+$/.test(p));
  return new Set(part ? part.split("_").slice(1) : []);
}
const homeKey = label => label.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z]/g, "");

/* Gleiche Rundung wie roundHalf() in app.js. */
function roundQty(v, unit) {
  if (/^(g|kg|ml|l)$/i.test(unit)) {
    return v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  }
  if (/^Prise/i.test(unit)) return Math.max(.5, Math.round(v * 2) / 2);
  if (v < .19) return .125;
  if (v < .375) return .25;
  return v >= 10 ? Math.round(v) : Math.round(v * 2) / 2;
}

const number = v => String(Math.round(v * 1000) / 1000).replace(".", ",");

/* "Zwiebel (klein)" und "Zwiebel, gewürfelt" sind beim Einkaufen dasselbe. */
const baseName = name => name.replace(/\s*\([^)]*\)/g, "").split(",")[0].trim();
const SINGULAR = { zehen: "zehe", dosen: "dose", prisen: "prise", kugeln: "kugel" };
// Wasser kommt aus dem Hahn ("Lauwarmes Wasser", "Kaltes Leitungswasser").
const TAP_WATER = /(^|\s)(leitungs)?wasser$/i;
const unitKey = u => SINGULAR[u.toLowerCase()] || u.toLowerCase();

/* Alle Zutaten hochgerechnet; gleicher Name und gleiche Einheit werden
   zusammengezählt, TL und EL ineinander umgerechnet. Bei Bereichen (1–2) zählt der größere Wert, damit nichts
   fehlt. Verschiedene Einheiten bleiben getrennt stehen. */
export function collect(recipes, wanted, home = new Set()) {
  const rows = new Map();
  for (const { id, servings } of wanted) {
    const r = recipes.find(x => x.id === id);
    if (!r) continue;
    const factor = r.servings ? servings / r.servings : 1;
    // "Salz, Pfeffer, Chili" zerlegt build.py in einzelne Zutaten (parts).
    const items = r.ingredientGroups.flatMap(g => g.items).flatMap(i => i.parts ? i.parts.map(p => ({ amount: i.amount, ...p })) : [i]);
    for (const item of items) {
      const a = item.amount;
      // Von "Salz und Pfeffer" bleibt übrig, was nicht im Haus ist.
      const labels = item.home || [], need = labels.filter(l => !home.has(homeKey(l)));
      if (labels.length && !need.length) continue;
      const name = need.length < labels.length ? need.join(" und ") : baseName(item.name);
      if (!name || TAP_WATER.test(name)) continue;
      const spoon = /^(TL|EL)$/.test(a.unit);
      const open = a.qty == null && NO_QUANTITY.has(a.unit);
      const key = name.toLowerCase() + "|" + (a.qty == null ? (open ? "" : a.unit) : "#" + (spoon ? "löffel" : unitKey(a.unit)));
      const row = rows.get(key) || { name, unit: open ? "" : a.unit, spoon, qty: a.qty == null ? null : 0 };
      // Löffel werden in TL gezählt (1 EL = 3 TL).
      if (a.qty != null) row.qty += (a.qtyTo ?? a.qty) * factor * (a.unit === "EL" ? 3 : 1);
      rows.set(key, row);
    }
  }
  const list = [...rows.values()];
  list.filter(x => x.spoon).forEach(x => {
    x.unit = x.qty >= 3 ? "EL" : "TL";
    if (x.unit === "EL") x.qty /= 3;
  });
  // "Salz nach Bedarf" entfällt, wenn Salz schon mit Menge in der Liste steht.
  const measured = new Set(list.filter(x => x.qty != null).map(x => x.name.toLowerCase()));
  return list
    .filter(x => x.qty != null || !measured.has(x.name.toLowerCase()))
    .map(x => [x.qty == null ? "" : number(roundQty(x.qty, x.unit)), x.unit, x.name].filter(Boolean).join(" "));
}

const page = (status, title, body, ld) => new Response(`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
${ld ? `<script type="application/ld+json">\n${JSON.stringify(ld).replace(/</g, "\\u003c")}\n</script>` : ""}
<style>
 body { font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1.5rem;
        line-height: 1.6; color: #141A15; background: #E8EBE3; }
 li { margin: .2rem 0; } a { color: #2F5D45; }
</style>
</head>
<body>
<h1>${esc(title)}</h1>
${body}
<p><a href="/#/plan">Zum Essensplan</a></p>
</body>
</html>
`, { status, headers: {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "public, max-age=300",
  "X-Robots-Tag": "noindex, nofollow",
} });

export default async (req) => {
  const url = new URL(req.url);
  let raw = "";
  try { raw = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || ""); } catch { /* unlesbar */ }
  const wanted = parseList(raw);
  let recipes;
  try {
    const res = await fetch(new URL("/data/recipes.json", url.origin));
    if (!res.ok) throw new Error(`recipes.json: ${res.status}`);
    recipes = await res.json();
  } catch (err) {
    console.error(err.message);
    return page(502, "Einkauf", "<p>Die Liste ist gerade nicht erreichbar. Bitte später nochmal versuchen.</p>");
  }
  const known = wanted.filter(w => recipes.some(r => r.id === w.id));
  const lines = collect(recipes, known, parseHome(raw));
  if (!lines.length && known.length) return page(200, "Einkauf", "<p>Alle Zutaten sind als „Immer im Haus“ markiert. Es gibt nichts einzukaufen.</p>");
  if (!lines.length) return page(404, "Einkauf", "<p>Dazu gibt es keine Zutaten.</p>");

  const titles = known.map(w => `${recipes.find(r => r.id === w.id).title} (${w.servings} Port.)`);
  const name = known.length === 1 ? titles[0] : `Einkauf für ${known.length} Gerichte`;
  const image = known.map(w => recipes.find(r => r.id === w.id).image).find(Boolean);
  return page(200, name, `<ul>${titles.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
<h2>Zutaten</h2>
<ul>${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>`, {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name,
    author: { "@type": "Person", name: "Private Sammlung" },
    recipeYield: "1 Portionen",
    // Bring! verlangt absolute Adressen, auch beim Bild.
    ...(image ? { image: `${url.origin}/${image.split("?")[0]}` } : {}),
    recipeIngredient: lines,
    recipeInstructions: titles.map(text => ({ "@type": "HowToStep", text })),
  });
};
