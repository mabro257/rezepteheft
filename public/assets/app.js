/* =========================================================================
   Rezepte – App-Logik
   Daten kommen aus data/recipes.js (window.RECIPES), erzeugt von build.py.
   ========================================================================= */
(() => {
"use strict";

/* Suchtext vereinheitlichen: "sosse" soll "Soße" finden und "mohre" die
   "Möhre". Index und Eingabe laufen durch dieselbe Funktion – entscheidend ist
   nicht die sprachliche Korrektheit, sondern dass beide Seiten gleich behandelt
   werden. */
function fold(text) {
  return String(text).toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u")
    .replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");
}

const words = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/* Alle Schrittgruppen eines Rezepts – bei Zubereitungsvarianten aus allen
   Varianten, damit die Suche auch Wörter aus der zweiten Fassung findet. */
const allStepGroups = r => r.stepVariants ? r.stepVariants.flatMap(v => v.stepGroups) : r.stepGroups;

const RECIPES = (window.RECIPES || []).map(r => ({
  ...r,
  search: [
    r.title, r.category, r.source, ...(r.tags || []),
    ...r.ingredientGroups.flatMap(g => [g.name, ...g.items.map(i => i.name)]),
    ...allStepGroups(r).flatMap(g => [g.name, ...g.items.map(s => s.label + " " + s.text)]),
    ...r.tips
  ].join(" "),
}));
RECIPES.forEach(r => {
  r.search = fold(r.search);
  /* Einzelne Felder für die Rangfolge und den Hinweis, warum ein Rezept
     gefunden wurde – ein Treffer im Titel zählt mehr als einer im Fließtext. */
  r.find = {
    title: fold(r.title),
    tags: fold([r.category, ...(r.tags || [])].join(" ")),
    ingredients: r.ingredientGroups.flatMap(g => g.items.map(i => i.name)),
    // Einmal beim Start zerlegt statt bei jedem Tastendruck.
    titleWords: words(r.title),
    ingredientWords: r.ingredientGroups.flatMap(g => g.items.flatMap(i => words(i.name))),
    steps: fold(allStepGroups(r).flatMap(g => g.items.map(s => s.label + " " + s.text)).join(" ")),
  };
});

const ACCENTS = {
  "Hauptspeise": "var(--basil)",
  "Backen": "var(--saffron)",
  "Dessert": "var(--plum)",
  "Snack": "var(--ember)",
  "Vorspeise": "var(--teal)",
  "Beilage": "var(--ink-2)",
  "Zutat": "var(--slate)",
  "Sonstiges": "var(--ink-3)"
};
const accent = c => ACCENTS[c] || "var(--ink-2)";

/* ---------- Speicher (fällt still auf den Arbeitsspeicher zurück) ---------- */
const mem = {};
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : (key in mem ? mem[key] : fallback); }
    catch { return key in mem ? mem[key] : fallback; }
  },
  set(key, value) {
    mem[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Privatmodus */ }
  }
};

/* ---------- Zustand ---------- */
const state = {
  q: "",
  terms: [],           // Suchwörter, gefaltet – alle müssen passen
  not: [],             // ausgeschlossene Zutaten ("ohne Aubergine"), gefaltet
  typed: {},           // gefaltetes Wort -> so, wie es eingetippt wurde
  cat: null,
  maxTime: 120,
  tags: new Set(),
  sort: "title",
  view: "list",        // "list" oder "plan"
  open: null,          // aktuelles Rezept
  variant: 0,          // gewählte Zubereitungsvariante im offenen Rezept
  panel: null,         // "form" oder "draft:<id>" – Formular bzw. Entwurf im Sheet
  servings: 0,
  checkedIng: new Set(),
  checkedStep: new Set(),
  cook: false,
  menuCook: null       // geöffnete Ansicht "Menü kochen"
};

const $ = sel => document.querySelector(sel);
/* Setzt eine Eigenschaft nur, wenn es das Element gibt. Fehlt eines – etwa weil
   der Browser noch eine ältere Fassung der Seite im Cache hat – läuft der Rest
   trotzdem weiter, statt dass die Liste leer bleibt. */
const set = (sel, apply) => { const n = $(sel); if (n) apply(n); return n; };
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------- Mengen formatieren ---------- */
const FRACS = [[.125, "⅛"], [.25, "¼"], [.333, "⅓"], [.5, "½"], [.667, "⅔"], [.75, "¾"]];

/* Umgerechnete Mengen auf halbe Einheiten runden: "1⅓ Prisen" oder "0,83
   Zwiebeln" misst niemand ab. Unter einer halben Einheit bleiben ¼ und ⅛
   stehen – aus ⅛ TL Chili soll kein halber werden. Ab 10 Stück nur ganze. */
function roundHalf(v, unit) {
  if (/^Prise/i.test(unit || "")) return Math.max(.5, Math.round(v * 2) / 2);
  if (v < .19) return .125;
  if (v < .375) return .25;
  return v >= 10 ? Math.round(v) : Math.round(v * 2) / 2;
}

/* scaled: Menge ist umgerechnet. Unveränderte Mengen stehen so da wie im
   Rezept (⅓ Würfel Hefe bleibt ⅓). */
function fmtQty(v, unit, scaled) {
  if (v == null) return "";
  const metric = /^(g|kg|ml|l)$/i.test(unit || "");
  if (scaled && !metric) v = roundHalf(v, unit);
  if (metric) {
    if (v >= 100) v = Math.round(v / 5) * 5;
    else if (v >= 10) v = Math.round(v);
    else v = Math.round(v * 10) / 10;
  }
  const r = Math.round(v * 1000) / 1000;
  if (Math.abs(r - Math.round(r)) < 0.02) return String(Math.round(r));
  const whole = Math.floor(r), rest = r - whole;
  for (const [f, glyph] of FRACS) if (Math.abs(rest - f) < 0.03) return (whole || "") + glyph;
  return (Math.round(r * 100) / 100).toString().replace(".", ",");
}

/* Menge oder Bereich ("1–2"); fallen beide Enden nach dem Runden zusammen,
   steht die Zahl nur einmal da. */
function qtyText(qty, qtyTo, unit, factor) {
  const scaled = Math.abs(factor - 1) > .001;
  const from = fmtQty(qty * factor, unit, scaled);
  const to = qtyTo != null ? fmtQty(qtyTo * factor, unit, scaled) : from;
  return from === to ? from : `${from}–${to}`;
}

function amountText(a, factor) {
  const f = factor || 1;
  const parts = [];
  if (a.prefix) parts.push(esc(a.prefix));
  if (a.qty != null) {
    parts.push(`<em>${qtyText(a.qty, a.qtyTo, a.unit, f)}</em>`);
  }
  if (a.unit) parts.push(esc(a.unit));
  let out = parts.join(" ");
  if (a.note) out += `<span class="ing__note">${esc(a.note)}</span>`;
  return out || esc(a.raw);
}

/* Schritt-Text mit mitskalierten Mengen. Die Stücke kommen aus build.py:
   'text' bleibt wie es ist, 'amount' wird mit dem Portionsfaktor gerechnet.
   'added' heißt: die Menge stand nicht im Originaltext, sondern kommt aus der
   Zutatenliste – sie braucht deshalb ein Leerzeichen zum folgenden Wort. */
function stepText(step, factor) {
  const parts = step.parts || [{ type: "text", value: step.text }];
  return parts.map(p => {
    if (p.type === "text") return esc(p.value);
    if (p.type === "item") return `<span class="step__item">${esc(p.value)}</span>`;
    if (p.type === "time") return `<span class="step__time" role="button" tabindex="0"
      data-seconds="${p.seconds}" title="Timer starten">${esc(p.value)}</span>`;
    const q = qtyText(p.qty, p.qtyTo, p.unit, factor);
    const label = p.unit ? `${q}\u202F${esc(p.unit)}` : q;
    return `<span class="step__amt">${label}</span>${p.added ? " " : ""}`;
  }).join("");
}

/* Bring! holt sich das Rezept serverseitig von seiner eigenen Seite unter
   /rezept/<id>.html – dort steht es als schema.org-Markup. baseQuantity und
   requestedQuantity übergeben die eingestellte Portionszahl, Bring rechnet die
   Mengen dann selbst um. Funktioniert nur auf der öffentlichen Adresse,
   nicht auf localhost: Bring muss die Seite erreichen können. */
function bringLink(r) {
  const page = new URL(`rezept/${r.id}.html`, location.href.split("#")[0]).href;
  const p = new URLSearchParams({
    url: page,
    source: "web",
    baseQuantity: String(r.servings || 1),
    requestedQuantity: String(state.servings || r.servings || 1),
  });
  return "https://api.getbring.com/rest/bringrecipes/deeplink?" + p;
}


/* =========================================================================
   Filter + Liste
   ========================================================================= */
/* =========================================================================
   Suche
   Mehrere Wörter grenzen ein ("feta paprika"). Während gesucht wird, steht
   oben, was am besten passt, und jede Karte sagt, wo das Wort vorkommt –
   sonst bleibt bei einem Treffer im Fließtext rätselhaft, warum das Rezept
   in der Liste steht.
   ========================================================================= */
/* Gleiche Sache, anderes Wort. Gefaltet geschrieben (siehe fold). Bewusst
   kurz gehalten: Jeder Eintrag erweitert die Treffer, ein zu großzügiger
   ("hack" trifft "gehackt") macht die Suche unbrauchbar. */
const SYNONYMS = [
  ["nudeln", "pasta", "spaghetti", "penne", "fusilli", "tagliatelle", "orzo", "ravioli"],
  ["sosse", "sauce"],
  ["chili", "chilli"],
  ["joghurt", "yoghurt", "jogurt"],
  ["brotchen", "buns"],
  ["burger", "patty", "patties"],
];

/* Ein Suchwort und seine Synonyme. "nudeln" findet so auch die Ravioli. */
function alts(term) {
  const group = SYNONYMS.find(g => g.includes(term));
  return group ? [term, ...group.filter(x => x !== term)] : [term];
}

const startsWord = (list, t) => list.some(w => w.startsWith(t));

/* Ein ganzes Wort zählt mehr als ein Wortteil: "kartoffel" soll die
   Kartoffeln der Patatas Bravas vor der Süßkartoffel im Titel finden. */
function termScore(r, t) {
  if (startsWord(r.find.titleWords, t)) return 120;
  if (r.find.tags.includes(t)) return 50;
  if (startsWord(r.find.ingredientWords, t)) return 60;
  if (r.find.title.includes(t)) return 30;
  if (r.find.ingredientWords.some(w => w.includes(t))) return 20;
  if (r.find.steps.includes(t)) return 8;
  return r.search.includes(t) ? 2 : 0;
}

function score(r) {
  return state.terms.reduce((sum, t) => sum + Math.max(...alts(t).map(a => termScore(r, a))), 0);
}

const termIn = (text, t) => alts(t).some(a => fold(text).includes(a));

/* Wo kommt das Wort vor? Nur für Wörter, die nicht schon im Titel stehen. */
function hitHint(r, missing = []) {
  const ings = [], tags = [], other = [];
  const add = (list, v) => { if (!list.includes(v)) list.push(v); };
  state.terms.forEach(t => {
    if (missing.includes(t) || termIn(r.title, t)) return;
    const ing = r.find.ingredients.find(n => termIn(n, t));
    const tag = (r.tags || []).find(x => termIn(x, t));
    if (ing) add(ings, mark(ing));
    else if (tag) add(tags, mark(tag));
    else add(other, termIn(r.find.steps, t) ? "in der Zubereitung" : "in den Tipps");
  });
  return [
    ings.length ? `${ings.length > 1 ? "Zutaten" : "Zutat"}: ${ings.join(", ")}` : "",
    tags.length ? `Tag: ${tags.join(", ")}` : "",
    ...other,
  ].filter(Boolean).join(" · ");
}

/* Hebt ganze Wörter hervor, die ein Suchwort enthalten. Ganze Wörter, weil
   fold() die Länge ändert ("ae" -> "a") und Zeichenpositionen sich deshalb
   nicht auf den Originaltext übertragen lassen. */
function mark(text) {
  if (!state.terms.length) return esc(text);
  return String(text).split(/([^\p{L}\p{N}]+)/u).map(w =>
    w && state.terms.some(t => termIn(w, t)) ? `<mark class="hit">${esc(w)}</mark>` : esc(w)
  ).join("");
}

/* "Meintest du …?" – für Tippfehler wie "zuchini". Verglichen wird mit allen
   Wörtern der Sammlung; ein Buchstabe Abstand, bei langen Wörtern zwei. */
let vocabulary = null;
function vocab() {
  if (vocabulary) return vocabulary;
  vocabulary = new Map();
  RECIPES.forEach(r => {
    const text = [r.title, ...(r.tags || []), ...r.find.ingredients,
      ...allStepGroups(r).flatMap(g => g.items.map(s => s.text))].join(" ");
    text.split(/[^\p{L}]+/u).forEach(w => {
      if (w.length >= 4 && !vocabulary.has(fold(w))) vocabulary.set(fold(w), w);
    });
  });
  return vocabulary;
}

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (Math.min(...cur) > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function correction(term) {
  if (term.length < 4 || RECIPES.some(r => alts(term).some(a => r.search.includes(a)))) return null;
  const max = term.length >= 8 ? 2 : 1;
  let best = null, bestD = max + 1;
  vocab().forEach((original, w) => {
    // Beim ersten Buchstaben vertippt sich kaum jemand: sonst wird aus "Gäste" "Paste".
    if (w[0] !== term[0]) return;
    const d = distance(term, w, max);
    if (d < bestD) { best = original; bestD = d; }
  });
  return best;
}

/* ---------- "ohne Aubergine" ----------
   Schließt Rezepte aus, in deren Zutatenliste das Wort steht. Schritte und
   Tipps zählen nicht: "schmeckt auch mit Aubergine" ist kein Grund. Verglichen
   werden Wortanfang und Wortende ("Zwiebel" trifft Frühlingszwiebel), nicht die
   Wortmitte – sonst träfe "Reis" die Preiselbeeren. */
const NOT_ALSO = {
  ei: ["eigelb", "eiweiss"],
  nuss: ["walnuss", "haselnuss", "mandel", "pistazie", "cashew"],
  pilz: ["champignon", "krauterseitling"],
  kase: ["feta", "parmesan", "mozzarella", "halloumi", "cheddar", "burrata", "ricotta", "brie", "gouda"],
};
const NOT_EXCEPT = {
  nuss: /^muskat/, milch: /^(kokos|mandel|soja|hafer|pflanzen)/, butter: /^(erdnuss|mandel)/, erbs: /^kicher/, hefe: /^hefeflocken/,
};
const notCache = new Map();
function notTest(term) {
  if (!notCache.has(term)) {
    const stem = term === "eier" ? "ei" : term.length >= 5 ? term.replace(/(en|n|e|s)$/, "") : term;
    const ends = stem.length <= 3
      ? new RegExp(`^${stem}(er)?$`)
      : new RegExp(`^${stem}|${stem}(e|n|en|er|s)?$`);
    const also = NOT_ALSO[stem] || [], except = NOT_EXCEPT[stem];
    notCache.set(term, w => (ends.test(w) && !(except && except.test(w))) || also.some(a => w.startsWith(a)));
  }
  return notCache.get(term);
}
const contains = (r, term) => r.find.ingredientWords.some(notTest(term));

const FILLERS = new Set(["mit", "und", "oder", "fur", "aus", "vom", "im", "in", "dem", "der", "die", "das"]);

/* Eingabe zerlegen: gesuchte Wörter, ausgeschlossene Zutaten, Füllwörter raus. */
function parseQuery(raw) {
  const terms = [], not = [], typed = {}, fillers = [];
  let excluding = false;
  raw.split(/[^\p{L}\p{N}-]+/u).filter(Boolean).forEach((word, i, all) => {
    const t = fold(word).replace(/[^\p{L}\p{N}-]/gu, "");
    if (!t) return;
    typed[t] = word[0].toUpperCase() + word.slice(1);
    if (t === "ohne") { excluding = true; return; }
    if (excluding) {
      if (t === "und" || t === "oder") return;
      not.push(t);
      // "ohne Pilze und Eier": nur ein "und" führt den Ausschluss fort.
      excluding = /^(und|oder)$/i.test(all[i + 1] || "");
      return;
    }
    (FILLERS.has(t) ? fillers : terms).push(t);
  });
  return { terms: terms.length || not.length ? terms : fillers, not, typed };
}

const hasTerm = (r, t) => alts(t).some(a => r.search.includes(a));

/* Filter ohne die Suchwörter: Ausschluss, Kategorie, Zeit, Tags. */
function allowed(r) {
  if (state.not.some(t => contains(r, t))) return false;
  if (state.cat && r.category !== state.cat) return false;
  // Am Anschlag (120) heißt der Regler "beliebig" – dann zählen auch längere Rezepte.
  if (state.maxTime < 120 && r.time > state.maxTime) return false;
  if (state.tags.size && ![...state.tags].every(t => (r.tags || []).includes(t))) return false;
  return true;
}

const matches = r => state.terms.every(t => hasTerm(r, t)) && allowed(r);

/* Passt kein Rezept zu allen Wörtern, sind die am nächsten dran, denen am
   wenigsten fehlt. */
function nearMisses() {
  if (state.terms.length < 2) return [];
  const list = RECIPES.filter(allowed)
    .map(r => ({ r, missing: state.terms.filter(t => !hasTerm(r, t)) }))
    .filter(x => x.missing.length < state.terms.length);
  const least = Math.min(...list.map(x => x.missing.length));
  return list.filter(x => x.missing.length === least)
    .map(x => ({ ...x, score: score(x.r) }))
    .sort((a, b) => b.score - a.score || a.r.title.localeCompare(b.r.title, "de"))
    .slice(0, 6);
}

function renderEmpty(count) {
  const host = $("#empty"), grid = $("#nearGrid");
  if (!host) return;
  host.hidden = count > 0;
  if (grid) { grid.hidden = true; grid.innerHTML = ""; }
  if (count > 0) return;
  const fixes = state.terms.map(t => ({ t, fix: correction(t) })).filter(x => x.fix);
  // Ein Tippfehler ist kein fehlendes Wort: erst die Korrektur anbieten.
  const near = grid && !fixes.length ? nearMisses() : [];
  const fixed = [
    ...state.terms.map(t => fixes.find(x => x.t === t)?.fix || state.typed[t] || t),
    ...state.not.map(t => "ohne " + (state.typed[t] || t)),
  ].join(" ");
  host.innerHTML =
    (fixes.length ? `Nichts gefunden. Meintest du <button type="button" class="empty__fix">${esc(fixed)}</button>?`
      : near.length ? "Kein Rezept enthält alles."
      : "Kein Rezept passt zu dieser Kombination. Suchbegriff kürzen oder einen Filter lösen.") +
    (near.length ? " Am nächsten dran:" : "");
  const fix = host.querySelector("button");
  if (fix) fix.onclick = () => {
    $("#search").value = fixed;
    setQuery(fixed);
  };
  if (near.length) {
    near.forEach(x => grid.append(card(x.r, x.missing)));
    grid.hidden = false;
  }
}

/* Sagt, was "ohne …" bewirkt hat – oder dass das Wort in keiner Zutatenliste
   steht. Sonst sähe "ohne Gluten" nach einem geprüften Ergebnis aus. */
function renderSearchNote() {
  set("#searchNote", n => {
    n.hidden = !state.not.length;
    n.textContent = state.not.map(t => {
      const hidden = RECIPES.filter(r => contains(r, t)).length, name = state.typed[t] || t;
      return hidden ? `Ohne ${name}: ${hidden} ${hidden === 1 ? "Rezept" : "Rezepte"} ausgeblendet.`
        : `„${name}“ steht in keiner Zutatenliste, danach kann die Suche nicht filtern.`;
    }).join(" ");
  });
}

function sorted(list) {
  const by = {
    title: (a, b) => a.title.localeCompare(b.title, "de"),
    time: (a, b) => a.time - b.time || a.title.localeCompare(b.title, "de"),
    kcal: (a, b) => (a.kcal ?? 1e9) - (b.kcal ?? 1e9),
    ingredients: (a, b) => a.ingredientCount - b.ingredientCount,
    lange: (a, b) => cookedRank(a) - cookedRank(b) || a.title.localeCompare(b.title, "de"),
  };
  const base = by[state.sort] || by.title;
  if (!state.terms.length) return [...list].sort(base);
  const scores = new Map(list.map(r => [r.id, score(r)]));
  return [...list].sort((a, b) => scores.get(b.id) - scores.get(a.id) || base(a, b));
}

function renderFacets() {
  const cats = [...new Set(RECIPES.map(r => r.category))].sort((a, b) => a.localeCompare(b, "de"));
  const catList = $("#catList");
  if (!catList) return;
  /* Mobil scrollt die Leiste seitlich. Ohne das Merken spränge sie bei jedem
     Klick an den Anfang, und die gerade gewählte Kategorie wäre weg. */
  const scrolled = catList.scrollLeft;
  catList.innerHTML = "";
  const mk = (label, value, n, dot) => {
    const b = el("button", "quickchip",
      `<span class="quickchip__dot" style="--dot:${dot}"></span>${esc(label)}<span class="quickchip__n">${n}</span>`);
    b.setAttribute("aria-pressed", String(state.cat === value));
    b.onclick = () => { state.cat = state.cat === value ? null : value; render(); };
    return b;
  };
  catList.append(mk("Alle", null, RECIPES.length, "var(--ink)"));
  cats.forEach(c => catList.append(mk(c, c, RECIPES.filter(r => r.category === c).length, accent(c))));
  catList.scrollLeft = scrolled;

  const tagCounts = new Map();
  RECIPES.forEach(r => (r.tags || []).forEach(t => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const tags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"));
  const tagHost = $("#tagList");
  if (!tagHost) return;
  tagHost.innerHTML = "";
  tags.forEach(([tag, n]) => {
    const b = el("button", "chip", `${esc(tag)} <span class="chip__n">${n}</span>`);
    b.setAttribute("aria-pressed", String(state.tags.has(tag)));
    b.onclick = () => { state.tags.has(tag) ? state.tags.delete(tag) : state.tags.add(tag); render(); };
    tagHost.append(b);
  });
}

function card(r, missing = []) {
  const c = el("article", "card");
  c.style.setProperty("--accent", accent(r.category));
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  const hint = state.terms.length ? hitHint(r, missing) : "";
  c.innerHTML = `
    ${r.image ? `<figure class="card__figure"><img src="${esc(r.image)}" alt="" loading="lazy" decoding="async"></figure>` : ""}
    <div class="card__top">
      <span class="card__cat">${esc(r.category)}</span>
   </div>
    <h3 class="card__title">${mark(r.title)}${onMenu(r.id) ? ` <span class="card__onmenu">geplant</span>` : ""}</h3>
    ${hint ? `<p class="card__hit">${hint}</p>` : ""}
    ${missing.length ? `<p class="card__missing">es fehlt: ${missing.map(t => esc(state.typed[t] || t)).join(", ")}</p>` : ""}
    ${(r.tags || []).length ? `<p class="card__tags">${r.tags.slice(0, 3).map(t => `<span>${esc(t)}</span>`).join("")}</p>` : ""}
    <p class="card__spec">
      <span>${r.time} min</span><span class="card__sep">/</span>
      <span>${r.servings} Port.</span><span class="card__sep">/</span>
      <span>${r.ingredientCount} Zutaten</span>
      ${r.kcal ? `<span class="card__sep">/</span><span>${r.kcal} kcal<span class="card__per">/100 g</span></span>` : ""}
    </p>
    ${state.sort === "lange" && lastCooked(r.id) ? `<p class="card__cooked">zuletzt gekocht ${fmtAgo(lastCooked(r.id))}</p>` : ""}`;
  c.onclick = () => openRecipe(r.id);
  c.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRecipe(r.id); } };
  return c;
}

/* =========================================================================
   Aktive Filter
   Auf dem Handy liegen Tags, Ernährung und Zeit in der eingeklappten
   Seitenleiste. Ohne diese Anzeige sah man nach dem Schließen nur noch
   "2 von 51 Rezepten" und wusste nicht, warum Rezepte fehlen.
   ========================================================================= */
function activeFilters() {
  const list = [];
  state.tags.forEach(t => list.push({ label: t, drop: () => state.tags.delete(t) }));
  if (state.maxTime < 120) list.push({ label: `bis ${state.maxTime} min`, drop: () => {
    state.maxTime = 120; set("#timeRange", n => { n.value = 120; });
  } });
  return list;
}

function renderActiveFilters(count) {
  const filters = activeFilters();
  set("#filterToggle", n => {
    const open = $("#rail")?.classList.contains("open");
    n.textContent = open ? "Schließen" : filters.length ? `Filter · ${filters.length}` : "Filter";
    n.setAttribute("aria-pressed", String(filters.length > 0));
  });
  set("#railDone", n => { n.textContent = count === 1 ? "1 Rezept anzeigen" : `${count} Rezepte anzeigen`; });
  const host = $("#activeFilters");
  if (!host) return;
  host.hidden = !filters.length;
  host.innerHTML = "";
  filters.forEach(f => {
    const b = el("button", "activechip", `${esc(f.label)}<span aria-hidden="true">×</span>`);
    b.setAttribute("aria-label", `Filter ${f.label} entfernen`);
    b.onclick = () => { f.drop(); render(); };
    host.append(b);
  });
  if (filters.length > 1) {
    const all = el("button", "activechip activechip--all", "Alle lösen");
    all.onclick = () => {
      state.tags.clear(); state.maxTime = 120;
      set("#timeRange", n => { n.value = 120; });
      render();
    };
    host.append(all);
  }
}

function render() {
  renderFacets();
  const list = sorted(RECIPES.filter(matches));
  const grid = $("#grid");
  grid.innerHTML = "";
  list.forEach(r => grid.append(card(r)));
  set("#count", n => {
    n.textContent = list.length === RECIPES.length
      ? `${list.length} Rezepte`
      : `${list.length} von ${RECIPES.length} Rezepten`;
  });
  const shownDrafts = drafts.filter(draftMatches);
  const hits = list.length + shownDrafts.length;
  set("#searchCount", n => {
    n.hidden = !state.q;
    n.textContent = hits === 1 ? "1 Treffer" : `${hits} Treffer`;
  });
  set("#searchClear", n => { n.hidden = !state.q; });
  document.body.classList.toggle("has-query", !!state.q);
  set("#timeOut", n => { n.textContent = state.maxTime >= 120 ? "beliebig" : `${state.maxTime} min`; });
  renderActiveFilters(list.length);
  renderEmpty(hits);
  renderSearchNote();
  renderDrafts(shownDrafts);
}


/* =========================================================================
   Essensplan

   Eigener Bereich neben der Rezeptliste. Ein Eintrag ist entweder ein Rezept
   aus der Sammlung oder nur ein Text ("Pizza bestellen") – kein Datum, keine
   Wochentage: geplant wird, was es demnächst gibt, nicht wann.
   Gespeichert wird allein im Browser dieses Geräts. Das ist bewusst so: ohne
   Server bleibt die App eine reine statische Seite. Preis dafür ist, dass der
   Plan nicht auf einem zweiten Gerät auftaucht.
   ========================================================================= */
const MENU_KEY = "essensplan.v1";
let menu = store.get(MENU_KEY, []);
if (!Array.isArray(menu)) menu = [];

const saveMenu = () => store.set(MENU_KEY, menu);
const menuOpen = () => menu.filter(e => !e.cooked);
const menuDone = () => menu.filter(e => e.cooked).sort((a, b) => (b.cookedAt || 0) - (a.cookedAt || 0));
const onMenu = id => menu.some(e => !e.cooked && e.recipe === id);
const recipeOf = e => RECIPES.find(r => r.id === e.recipe);
/* Portionen eines Eintrags; ohne eigene Angabe die des Rezepts. */
const entryServings = e => e.servings || recipeOf(e)?.servings || 1;

/* Wann ein Rezept zuletzt gekocht wurde. Eigener Speicher statt Archiv: Dort
   verschwindet ein Eintrag mit "Nochmal kochen" oder beim Entfernen. */
const COOKED_KEY = "gekocht.v1";
let cookedLog = store.get(COOKED_KEY, null);
if (!cookedLog || typeof cookedLog !== "object") {
  cookedLog = {};
  menu.forEach(e => { if (e.cooked && e.recipe) cookedLog[e.recipe] = Math.max(cookedLog[e.recipe] || 0, e.cookedAt || 0); });
  store.set(COOKED_KEY, cookedLog);
}
const lastCooked = id => cookedLog[id] || 0;
function setLastCooked(id, at) {
  if (!id) return;
  if (at) cookedLog[id] = at; else delete cookedLog[id];
  store.set(COOKED_KEY, cookedLog);
}
const DAY = 864e5;
const daysAgo = at => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
function fmtAgo(at) {
  const d = daysAgo(at);
  if (d <= 0) return "heute";
  if (d === 1) return "gestern";
  if (d < 14) return `vor ${d} Tagen`;
  if (d < 61) return `vor ${Math.round(d / 7)} Wochen`;
  if (d < 365) return `vor ${Math.round(d / 30.4)} Monaten`;
  return "vor über einem Jahr";
}
/* "Lange nicht gekocht": was vor mindestens zwei Wochen dran war (Ältestes
   zuerst), dann nie Gekochtes, zuletzt gerade erst Gekochtes. */
function cookedRank(r) {
  const at = lastCooked(r.id);
  if (!at) return 1e15;
  return daysAgo(at) >= 14 ? at : 2e15 + at;
}
/* Offener Eintrag eines Rezepts in genau einem Zusammenhang: in einem Menü
   (Name) oder einzeln (ohne Menü). Steht ein Rezept in zwei Menüs, wird es
   für jedes Menü getrennt geplant – es gilt nur dort als geplant, wo es
   angetippt wurde. */
const planEntry = (id, menuName) =>
  menu.find(e => !e.cooked && e.recipe === id && (e.menu || null) === (menuName || null));
const inMenu = (id, menuName) => !!planEntry(id, menuName);
// Knopf im Rezept: steht es nur über ein Menü im Plan, heißt er "Einzeln einplanen".
const planLabel = r => inMenu(r.id, null) ? "Im Essensplan ✓" : onMenu(r.id) ? "Einzeln einplanen" : "Einplanen";

function menuAdd(title, recipeId, menuName, servings) {
  title = String(title || "").trim();
  if (!title) return false;
  /* Dasselbe Rezept nicht zweimal im selben Zusammenhang führen; in einem
     anderen Menü oder zusätzlich einzeln darf es ein zweites Mal stehen. */
  if (recipeId && inMenu(recipeId, menuName)) return false;
  const entry = {
    id: "e" + Date.now() + Math.round(Math.random() * 1e4),
    recipe: recipeId || null,
    title,
    bought: false,
    cooked: false,
    cookedAt: null,
  };
  if (menuName) entry.menu = menuName;
  if (recipeId && servings) entry.servings = servings;
  menu.push(entry);
  saveMenu();
  return entry;
}

/* =========================================================================
   Ganze Menüs ("Menü: Grillabend" im Rezeptkopf der Datei)
   Ein Menü ist nur ein Name, den mehrere Rezepte tragen. Einplanen legt alle
   noch nicht geplanten Gänge auf einmal in den Essensplan – mit Rückgängig.
   ========================================================================= */
const COURSE_ORDER = ["Vorspeise", "Snack", "Hauptspeise", "Beilage", "Zutat", "Backen", "Dessert"];
const MENUS = (() => {
  const m = new Map();
  RECIPES.forEach(r => (r.menus || []).forEach(n => {
    if (!m.has(n)) m.set(n, []);
    m.get(n).push(r);
  }));
  const rank = r => { const i = COURSE_ORDER.indexOf(r.category); return i < 0 ? 99 : i; };
  return [...m].map(([name, list]) => ({
    name, recipes: list.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "de")),
  })).sort((a, b) => a.name.localeCompare(b.name, "de"));
})();
const menuPlanned = m => m.recipes.every(r => inMenu(r.id, m.name));

function planWholeMenu(name, after) {
  const m = MENUS.find(x => x.name === name);
  if (!m) return;
  const added = m.recipes.map(r => menuAdd(r.title, r.id, m.name)).filter(Boolean);
  if (state.view === "list") render();
  renderMenu();
  if (after) after();
  if (!added.length) { toast(`„${m.name}“ ist schon eingeplant`); return; }
  toast(`${m.name}: ${added.length} ${added.length === 1 ? "Rezept" : "Rezepte"} eingeplant`, "Rückgängig", () => {
    const ids = new Set(added.map(e => e.id));
    menu = menu.filter(e => !ids.has(e.id));
    saveMenu();
    renderMenu();
    if (state.view === "list") render();
    if (after) after();
  });
}

const menuPlannedCount = m => m.recipes.filter(r => inMenu(r.id, m.name)).length;

/* Ganzes Menü wieder herausnehmen: nur die offenen Einträge dieses Menüs.
   Einzeln oder für ein anderes Menü Geplantes bleibt stehen. Mit Rückgängig. */
function unplanMenu(name, after) {
  const m = MENUS.find(x => x.name === name);
  if (!m) return;
  const removed = [];
  menu = menu.filter((e, i) => {
    if (!e.cooked && e.menu === name) { removed.push([i, e]); return false; }
    return true;
  });
  saveMenu();
  const refresh = () => { renderMenu(); if (state.view === "list") render(); if (after) after(); };
  refresh();
  toast(`${m.name}: ${removed.length} ${removed.length === 1 ? "Rezept" : "Rezepte"} entfernt`, "Rückgängig", () => {
    removed.forEach(([i, e]) => menu.splice(Math.min(i, menu.length), 0, e));
    saveMenu();
    refresh();
  });
}

/* Einzelnen Gang eines Menüs ein- oder ausplanen. */
function toggleMenuDish(name, id) {
  const r = RECIPES.find(x => x.id === id);
  if (!r) return;
  const open = planEntry(id, name);
  if (open) { menuRemove(open.id); return; }
  menuAdd(r.title, r.id, name);
  renderMenu();
  if (state.view === "list") render();
}

/* Karte je Menü: Gänge einzeln antippen, alle auf einmal einplanen oder
   herausnehmen, und von hier aus das ganze Menü kochen. */
function renderMenuPresets() {
  const host = $("#menuPresets");
  if (!host) return;
  host.innerHTML = MENUS.length ? `
    <h2 class="block__title">Menüs</h2>
    <div class="presets">${MENUS.map(m => {
      const n = menuPlannedCount(m), all = n === m.recipes.length;
      return `
      <div class="preset" data-state="${all ? "all" : n ? "some" : "none"}">
        <div class="preset__head">
          <span class="preset__name">${esc(m.name)}</span>
          <span class="preset__count">${n ? `${n}/${m.recipes.length} geplant` : `${m.recipes.length} Gänge`}</span>
        </div>
        <div class="preset__dishes">${m.recipes.map(r => `
          <button type="button" class="dish" data-dish="${esc(r.id)}" data-menu="${esc(m.name)}" aria-pressed="${inMenu(r.id, m.name)}">${esc(r.title)}</button>`).join("")}
        </div>
        <div class="preset__actions">
          ${all ? "" : `<button type="button" class="ghost-btn" data-preset="${esc(m.name)}">${n ? "Rest einplanen" : "Alle einplanen"}</button>`}
          ${n ? `<button type="button" class="ghost-btn" data-unplan="${esc(m.name)}">${all ? "Menü entfernen" : "Entfernen"}</button>` : ""}
          <button type="button" class="ghost-btn preset__cook" data-cook-menu="${esc(m.name)}">Menü kochen</button>
        </div>
      </div>`;
    }).join("")}
    </div>` : "";
  host.querySelectorAll("[data-preset]").forEach(b =>
    b.onclick = () => planWholeMenu(b.dataset.preset));
  host.querySelectorAll("[data-unplan]").forEach(b =>
    b.onclick = () => unplanMenu(b.dataset.unplan));
  host.querySelectorAll("[data-dish]").forEach(b =>
    b.onclick = () => toggleMenuDish(b.dataset.menu, b.dataset.dish));
  host.querySelectorAll("[data-cook-menu]").forEach(b =>
    b.onclick = () => openMenuCook(b.dataset.cookMenu));
}

function menuPatch(id, patch) {
  const e = menu.find(x => x.id === id);
  if (!e) return;
  Object.assign(e, patch);
  saveMenu();
  renderMenu();
  if (state.view === "list") render();
}

/* Entfernen ohne Rückfrage, aber mit Rückgängig – ein Fehltipper auf das
   kleine Kreuz soll nichts kosten. */
function menuRemove(id) {
  const i = menu.findIndex(x => x.id === id);
  if (i < 0) return;
  const [entry] = menu.splice(i, 1);
  saveMenu();
  renderMenu();
  if (state.view === "list") render();
  toast(`„${entry.title}“ entfernt`, "Rückgängig", () => {
    menu.splice(Math.min(i, menu.length), 0, entry);
    saveMenu();
    renderMenu();
    if (state.view === "list") render();
    if (state.open) renderSheet();
  });
}

/* =========================================================================
   Zusammen kochen – Teil des Essensplans
   Was im Plan steht, bestimmt die frischen Zutaten. Vorgeschlagen werden
   Rezepte, die dieselben schnell verderblichen Zutaten aufbrauchen. Früher
   war das ein eigener Auswahlmodus in der Rezeptliste – zwei Arten zu planen
   nebeneinander, die nichts voneinander wussten.
   Gezählt wird nur, was schnell verdirbt – die Liste dazu entsteht in build.py.
   ========================================================================= */
function menuRecipes() {
  return menuOpen().map(e => RECIPES.find(r => r.id === e.recipe)).filter(Boolean);
}

function menuFresh() {
  const all = new Set();
  menuRecipes().forEach(r => (r.fresh || []).forEach(f => all.add(f)));
  return [...all].sort((a, b) => a.localeCompare(b, "de"));
}

function menuSuggestions() {
  const wanted = new Set(menuFresh());
  if (!wanted.size) return [];
  const planned = new Set(menuRecipes().map(r => r.id));
  return RECIPES
    .filter(r => !planned.has(r.id))
    .map(r => ({ recipe: r, shared: (r.fresh || []).filter(f => wanted.has(f)) }))
    .filter(x => x.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length ||
                    a.recipe.time - b.recipe.time ||
                    a.recipe.title.localeCompare(b.recipe.title, "de"))
    .slice(0, 6);
}

function renderMenuSuggest() {
  const host = $("#menuSuggest");
  if (!host) return;
  const fresh = menuFresh();
  host.innerHTML = "";
  if (!menuRecipes().length) return;
  host.append(el("div", "menu__fresh", `
    <h2 class="block__title">Frisch einzukaufen</h2>
    <p class="menu__freshlist">${fresh.length
      ? fresh.map(f => `<span>${esc(f)}</span>`).join("")
      : "Nichts davon verdirbt schnell – der Plan kann warten."}</p>`));
  const hits = menuSuggestions();
  if (!hits.length) return;
  host.append(el("h2", "block__title menu__sugtitle", "Passt dazu – verbraucht dieselben frischen Zutaten"));
  const wrap = el("div", "grid");
  hits.forEach(({ recipe, shared }) => {
    const c = card(recipe);
    c.classList.add("card--suggested");
    c.insertBefore(el("p", "card__shared",
      `teilt ${shared.length}: ${shared.map(f => esc(f)).join(", ")}`), c.querySelector(".card__spec"));
    const b = el("button", "plan-btn", "+ Einplanen");
    b.onclick = e => { e.stopPropagation(); menuAdd(recipe.title, recipe.id); renderMenu(); };
    c.append(b);
    wrap.append(c);
  });
  host.append(wrap);
}

function mealRow(e, archived) {
  const label = e.menu ? `<span class="meal__menu">${esc(e.menu)}</span>` : "";
  const name = e.recipe
    ? `<button class="meal__title meal__title--link" data-open="${esc(e.recipe)}" data-entry="${e.id}">${label}${esc(e.title)}</button>`
    : `<span class="meal__title">${label}${esc(e.title)}</span>`;
  const n = entryServings(e);
  const portions = e.recipe && !archived ? `
      <div class="stepper meal__servings" role="group" aria-label="Portionen">
        <button data-less="${e.id}" aria-label="Weniger Portionen" ${n <= 1 ? "disabled" : ""}>−</button>
        <span>${n} Port.</span>
        <button data-more="${e.id}" aria-label="Mehr Portionen" ${n >= 24 ? "disabled" : ""}>+</button>
      </div>` : "";
  const checks = archived ? `
      ${e.cookedAt ? `<span class="meal__ago">${fmtAgo(e.cookedAt)}</span>` : ""}
      <button class="ghost-btn" data-again="${e.id}">Nochmal kochen</button>` : `${portions}
      <label class="check"><input type="checkbox" data-bought="${e.id}"${e.bought ? " checked" : ""}><span>eingekauft</span></label>
      <label class="check"><input type="checkbox" data-cooked="${e.id}"><span>gekocht</span></label>`;
  return `<li class="meal${archived ? " meal--done" : ""}${e.bought && !archived ? " meal--bought" : ""}">
    ${name}
    <div class="meal__actions">${checks}
      <button class="meal__x" data-del="${e.id}" aria-label="Eintrag entfernen">${ICON_CLOSE}</button>
    </div>
  </li>`;
}

/* Alles auf einmal einkaufen: die offenen, noch nicht eingekauften Rezepte
   mit ihren Portionen. Die Liste stellt /einkauf/… zusammen (Netlify-Funktion),
   Bring! holt sie dort ab wie ein einzelnes Rezept. Einträge ohne Rezept haben
   keine Zutaten. */
const toBuy = () => menuOpen().filter(e => !e.bought && e.recipe && recipeOf(e));

function shopLink(list) {
  const page = new URL("einkauf/" + list.map(e => `${e.recipe}_${entryServings(e)}`).join("~"),
    location.href.split(/[?#]/)[0]).href;
  return "https://api.getbring.com/rest/bringrecipes/deeplink?" + new URLSearchParams({
    url: page, source: "web", baseQuantity: "1", requestedQuantity: "1",
  });
}

function shopBox() {
  const list = toBuy();
  if (!list.length) return "";
  const rest = menuOpen().length - list.length;
  return `<div class="menu__shop">
    <a class="ghost-btn bring" href="${esc(shopLink(list))}" target="_blank" rel="noopener">${
      list.length === 1 ? "Zutaten in Bring! öffnen" : `Zutaten für ${list.length} Gerichte in Bring! öffnen`}</a>
    ${rest ? `<p class="menu__shopnote">Ohne schon Eingekauftes und Einträge ohne Rezept.</p>` : ""}
  </div>`;
}

/* Direkt nach "gekocht": Rückgängig und der Weg zum Vorschlag, solange man
   noch weiß, was nicht gepasst hat. Nur Fehler und Verbesserungen – kein
   "gerne wieder", das wäre nur Rauschen in den Vorschlägen. */
let justCooked = null;   // { id, before } – Eintrag und vorheriger Zeitpunkt

function cookedBox() {
  const e = justCooked && menu.find(x => x.id === justCooked.id && x.cooked);
  if (!e) return "";
  return `<div class="cooked" role="status">
    <p><strong>${esc(e.title)}</strong> ist gekocht.${e.recipe && recipeOf(e) ? " Stimmte etwas nicht oder geht etwas besser?" : ""}</p>
    <div class="cooked__btns">
      ${e.recipe && recipeOf(e) ? `<button type="button" class="ghost-btn" data-improve="${esc(e.recipe)}">Verbesserung melden</button>` : ""}
      <button type="button" class="ghost-btn" data-uncook="${e.id}">Rückgängig</button>
      <button type="button" class="meal__x" data-cookedok aria-label="Hinweis schließen">${ICON_CLOSE}</button>
    </div>
  </div>`;
}

function markCooked(id) {
  const e = menu.find(x => x.id === id);
  if (!e) return;
  const now = Date.now();
  justCooked = { id, before: lastCooked(e.recipe) };
  setLastCooked(e.recipe, now);
  menuPatch(id, { cooked: true, cookedAt: now });
}

function openFeedback(id) {
  justCooked = null;
  openRecipe(id);
  const sheet = $("#sheet");
  sheet.querySelector('[data-act="feedback-open"]')?.click();
  sheet.querySelector("#feedback")?.scrollIntoView({ block: "start" });
}

function renderMenu() {
  const openHost = $("#menuOpen"), doneHost = $("#menuArchive");
  const n = menuOpen().length;
  [["#menuCount", n], ["#menuCountRail", n]].forEach(([sel, v]) =>
    set(sel, el => { el.textContent = v; el.hidden = v === 0; }));
  if (!openHost || !doneHost) return;

  const list = menuOpen();
  openHost.innerHTML = cookedBox() + (list.length
    ? `<h2 class="block__title">Geplant <span class="menu__n">${list.length}</span></h2>
       <ul class="meals">${list.map(e => mealRow(e, false)).join("")}</ul>${shopBox()}`
    : `<p class="menu__empty">Noch nichts geplant. Oben ein Rezept auswählen oder frei eintippen – der Plan bleibt auf diesem Gerät.</p>`);

  renderMenuSuggest();
  renderMenuPresets();

  const done = menuDone();
  doneHost.innerHTML = done.length
    ? `<h2 class="block__title menu__arch">Archiv <span class="menu__n">${done.length}</span></h2>
       <ul class="meals meals--archive">${done.map(e => mealRow(e, true)).join("")}</ul>`
    : "";

  const host = $("#menuview");
  host.querySelectorAll("[data-bought]").forEach(b =>
    b.onchange = () => menuPatch(b.dataset.bought, { bought: b.checked }));
  /* "gekocht" ist der Abschluss: der Eintrag wandert ins Archiv, statt in der
     Liste als abgehakt stehen zu bleiben. */
  host.querySelectorAll("[data-cooked]").forEach(b =>
    b.onchange = () => markCooked(b.dataset.cooked));
  host.querySelectorAll("[data-uncook]").forEach(b => b.onclick = () => {
    const e = menu.find(x => x.id === b.dataset.uncook);
    setLastCooked(e?.recipe, justCooked?.before);
    justCooked = null;
    menuPatch(b.dataset.uncook, { cooked: false, cookedAt: null });
  });
  host.querySelectorAll("[data-improve]").forEach(b =>
    b.onclick = () => openFeedback(b.dataset.improve));
  host.querySelectorAll("[data-cookedok]").forEach(b =>
    b.onclick = () => { justCooked = null; renderMenu(); });
  // Portionen je Eintrag; der Fokus bleibt auf dem Knopf, obwohl neu gezeichnet wird.
  [["less", -1], ["more", 1]].forEach(([k, step]) => host.querySelectorAll(`[data-${k}]`).forEach(b =>
    b.onclick = () => {
      const id = b.dataset[k], e = menu.find(x => x.id === id);
      menuPatch(id, { servings: Math.min(24, Math.max(1, entryServings(e) + step)) });
      host.querySelector(`[data-${k}="${id}"]`)?.focus();
    }));
  host.querySelectorAll("[data-again]").forEach(b =>
    b.onclick = () => menuPatch(b.dataset.again, { cooked: false, cookedAt: null, bought: false }));
  host.querySelectorAll("[data-del]").forEach(b =>
    b.onclick = () => menuRemove(b.dataset.del));
  host.querySelectorAll("[data-open]").forEach(b =>
    b.onclick = () => {
      const e = menu.find(x => x.id === b.dataset.entry);
      openRecipe(b.dataset.open, e && !e.cooked ? entryServings(e) : 0);
    });
}

/* =========================================================================
   Neue Rezepte

   Eingereicht wird über eine Netlify-Funktion, die das Rezept als Pull
   Request anlegt. In die Sammlung kommt es erst nach Überarbeitung und
   Freigabe – bis dahin steht es auf dem einreichenden Gerät als Entwurf,
   so wie es eingetippt wurde. Steht das fertige Rezept (gleiche ID) in der
   Sammlung, verschwindet der Entwurf von selbst.
   ========================================================================= */
const DRAFT_KEY = "entwuerfe.v1";
const CODE_KEY = "rezeptcode.v1";
const FROM_KEY = "rezeptvon.v1";
const CATEGORIES = ["Hauptspeise", "Vorspeise", "Beilage", "Backen", "Snack", "Dessert", "Zutat"];
let drafts = store.get(DRAFT_KEY, []);
if (!Array.isArray(drafts)) drafts = [];
drafts = drafts.filter(d => !RECIPES.some(r => r.id === d.id));
const saveDrafts = () => store.set(DRAFT_KEY, drafts.map(({ search, ...d }) => d));
saveDrafts();
let formDraft = null;   // halb ausgefülltes Formular, überlebt ein versehentliches Zurück

/* Wie slugify() in build.py – daran erkennt die App das freigegebene Rezept. */
function slugify(text) {
  let t = String(text).toLowerCase();
  for (const [a, b] of [["ä", "ae"], ["ö", "oe"], ["ü", "ue"], ["ß", "ss"],
                        ["ı", "i"], ["ş", "s"], ["ç", "c"], ["ğ", "g"]]) t = t.split(a).join(b);
  t = t.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const splitLines = s => String(s || "").split(/\r?\n/)
  .map(l => l.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")).filter(Boolean);

function draftCard(d) {
  const c = el("article", "card card--draft");
  c.style.setProperty("--accent", accent(d.category));
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  c.innerHTML = `
    <div class="card__top">
      <span class="card__cat">${esc(d.category)}</span>
      <span class="card__draft">${d.status === "sent" ? "Entwurf" : "Nicht gesendet"}</span>
    </div>
    <h3 class="card__title">${mark(d.title)}</h3>
    <p class="card__spec">
      ${d.time ? `<span>${d.time} min</span><span class="card__sep">/</span>` : ""}
      ${d.servings ? `<span>${d.servings} Port.</span><span class="card__sep">/</span>` : ""}
      <span>${d.ingredients.length ? `${d.ingredients.length} Zutaten`
        : d.photos?.length ? (d.photos.length === 1 ? "als Foto" : `${d.photos.length} Fotos`) : "als Text eingefügt"}</span>
    </p>`;
  c.onclick = () => openDraft(d.id);
  c.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDraft(d.id); } };
  return c;
}

/* Entwürfe zählen bei Suche und Kategorie mit – wer sein eingereichtes
   Rezept sucht, soll es finden. Tags und Zeit haben sie noch nicht; ist
   einer dieser Filter aktiv, bleiben sie deshalb weg. */
function draftMatches(d) {
  if (state.tags.size || state.maxTime < 120) return false;
  if (state.cat && d.category !== state.cat) return false;
  if (!state.terms.length) return true;
  d.search ??= fold([d.title, d.category, d.source, ...d.ingredients, ...d.steps, ...d.tips, d.text || ""].join(" "));
  return state.terms.every(t => alts(t).some(a => d.search.includes(a)));
}

function renderDrafts(list) {
  const host = $("#drafts");
  if (!host) return;
  host.hidden = !list.length;
  if (!list.length) return;
  host.innerHTML = `<h2 class="drafts__title">Eingereicht · wartet auf Freigabe</h2><div class="grid drafts__grid"></div>`;
  list.forEach(d => host.querySelector(".drafts__grid").append(draftCard(d)));
}

function openPanel(panel, hash) {
  saveProgress();
  state.open = null;
  state.panel = panel;
  document.body.classList.add("locked");
  if (location.hash !== hash) history.pushState({ panel }, "", hash);
}

function openDraft(id) {
  if (!drafts.some(d => d.id === id)) return;
  openPanel("draft:" + id, "#/e/" + encodeURIComponent(id));
  renderDraft(id);
}

/* Der Weg zum neuen Rezept, Schritt für Schritt im selben Sheet:
     code → choice → link → form (vorausgefüllt) oder text (eingefügt)
                   → form (selbst geschrieben)
   Der Code kommt zuerst, damit niemand ein ganzes Rezept tippt und erst beim
   Absenden erfährt, dass er nicht einreichen darf. Ein einmal geprüfter Code
   wird gemerkt. */
let newStep = "code";
let newNotice = "";

async function api(body) {
  const res = await fetch("/api/rezept-einreichen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function openForm() {
  openPanel("form", "#/neu");
  newStep = store.get(CODE_KEY, "") ? (formDraft?.step || "choice") : "code";
  newNotice = "";
  renderNew();
}

function goStep(step, notice = "") {
  newStep = step;
  newNotice = notice;
  if (formDraft) formDraft.step = step === "code" ? formDraft.step : step;
  renderNew();
}

const TITLES = {
  code: "Rezept einreichen",
  choice: "Wie kommt das Rezept rein?",
  link: "Aus dem Netz übernehmen",
  form: "Rezept eintragen",
  text: "Rezepttext einfügen",
  photo: "Foto hochladen",
};

function renderNew() {
  const f = formDraft || {};
  const v = k => esc(f[k] || "");
  const sheet = $("#sheet");
  sheet.hidden = false;
  sheet.onclick = null;
  sheet.classList.remove("cook");
  sheet.style.setProperty("--accent", "var(--saffron)");

  const back = newStep === "code" || newStep === "choice" ? ""
    : `<button type="button" class="newrecipe__back" data-act="choice">← Andere Art wählen</button>`;
  const title = `
        <label class="newrecipe__field">
          <span>Titel</span>
          <input type="text" name="title" maxlength="120" required value="${v("title")}" placeholder="z. B. Türkische Linsensuppe">
          <small class="newrecipe__dupe" id="dupeHint" hidden></small>
        </label>`;
  const category = `
          <label class="newrecipe__field">
            <span>Kategorie</span>
            <select name="category">${CATEGORIES.map(c =>
              `<option${(f.category || "Hauptspeise") === c ? " selected" : ""}>${c}</option>`).join("")}</select>
          </label>`;
  const tail = `
        <label class="newrecipe__field">
          <span>Quelle <em>optional, Name oder Link</em></span>
          <input type="text" name="source" maxlength="300" value="${v("source")}" placeholder="z. B. Oma, Kochbuch oder https://…">
        </label>
        <label class="newrecipe__field">
          <span>Anmerkung für Marcel <em>optional</em></span>
          <textarea name="note" rows="2" maxlength="1000">${v("note")}</textarea>
        </label>
        <label class="newrecipe__field">
          <span>Von <em>optional</em></span>
          <input type="text" name="from" maxlength="60" autocomplete="name" value="${esc(f.from ?? store.get(FROM_KEY, ""))}">
        </label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="feedback__trap">
        <div class="newrecipe__actions">
          <button type="submit" class="ghost-btn newrecipe__send">Einreichen</button>
          <span class="newrecipe__status" id="newRecipeStatus" role="status"></span>
        </div>`;

  const steps = {
    code: `
        <p class="newrecipe__intro">Neue Rezepte kann einreichen, wer den Zugangscode kennt. Den bekommst du von Marcel.</p>
        <label class="newrecipe__field newrecipe__field--narrow">
          <span>Zugangscode</span>
          <input type="password" name="code" required autocomplete="off" autocapitalize="off" enterkeyhint="go">
        </label>
        <div class="newrecipe__actions">
          <button type="submit" class="ghost-btn newrecipe__send">Weiter</button>
          <span class="newrecipe__status" id="newRecipeStatus" role="status"></span>
        </div>`,
    choice: `
        <div class="newrecipe__choices">
          <button type="button" class="newrecipe__choice" data-act="link">
            <strong>Aus dem Netz übernehmen</strong>
            <span>Link zu einem Rezept einfügen – von einer Rezeptseite oder aus Pinterest</span>
          </button>
          <button type="button" class="newrecipe__choice" data-act="photo">
            <strong>Foto hochladen</strong>
            <span>Rezept aus Kochbuch, Zeitschrift oder von einem Zettel fotografieren oder ein Bild auswählen</span>
          </button>
          <button type="button" class="newrecipe__choice" data-act="form">
            <strong>Selbst aufschreiben</strong>
            <span>Zutaten und Schritte von Hand eintragen – aus dem Kochbuch, von Oma oder aus dem Kopf</span>
          </button>
        </div>`,
    link: `
        <p class="newrecipe__intro">Füge den Link ein. Die App holt Titel, Zutaten und Schritte von der Seite, danach kannst du alles prüfen.</p>
        <label class="newrecipe__field">
          <span>Link</span>
          <input type="url" name="url" required inputmode="url" autocomplete="off" enterkeyhint="go" value="${v("url")}" placeholder="https://…">
        </label>
        <div class="newrecipe__actions">
          <button type="submit" class="ghost-btn newrecipe__send">Rezept holen</button>
          <span class="newrecipe__status" id="newRecipeStatus" role="status"></span>
        </div>`,
    form: `${title}
        <div class="newrecipe__row newrecipe__row--meta">${category}
          <label class="newrecipe__field">
            <span>Portionen</span>
            <input type="number" name="servings" min="1" max="24" inputmode="numeric" value="${v("servings")}" placeholder="2">
          </label>
          <label class="newrecipe__field">
            <span>Minuten</span>
            <input type="number" name="time" min="1" max="1440" inputmode="numeric" value="${v("time")}" placeholder="30">
          </label>
        </div>
        <label class="newrecipe__field">
          <span>Zutaten <em>eine pro Zeile, Menge zuerst</em></span>
          <textarea name="ingredients" rows="7" required placeholder="200 g rote Linsen&#10;1 Zwiebel&#10;2 EL Tomatenmark">${v("ingredients")}</textarea>
        </label>
        <label class="newrecipe__field">
          <span>Zubereitung <em>ein Schritt pro Zeile</em></span>
          <textarea name="steps" rows="7" required placeholder="Zwiebel würfeln und in Öl glasig dünsten.&#10;Linsen und Brühe dazugeben, 20 Minuten köcheln.">${v("steps")}</textarea>
        </label>
        <label class="newrecipe__field">
          <span>Tipps <em>optional</em></span>
          <textarea name="tips" rows="2">${v("tips")}</textarea>
        </label>${tail}`,
    text: `${title}
        <div class="newrecipe__row newrecipe__row--text">${category}</div>
        <label class="newrecipe__field">
          <span>Rezepttext <em>einfach alles einfügen, Marcel sortiert es</em></span>
          <textarea name="text" rows="12" required placeholder="Zutaten und Zubereitung, so wie sie im Beitrag stehen">${v("text")}</textarea>
        </label>${tail}`,
    photo: `${title}
        <div class="newrecipe__row newrecipe__row--text">${category}</div>
        <div class="newrecipe__field">
          <span>Fotos <em>bis zu ${MAX_PHOTOS}, z. B. für eine Doppelseite</em></span>
          <div class="newrecipe__photos" id="photoList"></div>
          <label class="ghost-btn newrecipe__pick" tabindex="0">
            <input type="file" accept="image/*" multiple id="photoInput" class="newrecipe__file">
            <span id="pickLabel">Foto aufnehmen oder auswählen</span>
          </label>
        </div>${tail}`,
  };

  sheet.innerHTML = `
    <div class="sheet__bar">
      <button class="icon-btn nowrap" data-act="close">←<span class="lbl"> Zurück</span></button>
    </div>
    <div class="sheet__wrap">
      <form class="newrecipe" id="newRecipeForm" novalidate>
        <header class="sheet__head">
          <p class="sheet__eyebrow">Neues Rezept</p>
          <h1 class="sheet__title" id="sheetTitle">${TITLES[newStep]}</h1>
        </header>
        ${back}
        ${newNotice ? `<p class="newrecipe__notice">${esc(newNotice)}</p>` : ""}
        ${steps[newStep]}
      </form>
    </div>`;

  const form = sheet.querySelector("#newRecipeForm");
  const status = sheet.querySelector("#newRecipeStatus");
  const read = () => Object.fromEntries(new FormData(form));
  const dupe = () => {
    if (!form.elements.title) return;
    const id = slugify(form.elements.title.value);
    const hit = id && (RECIPES.find(r => r.id === id) || drafts.find(d => d.id === id));
    set("#dupeHint", n => { n.hidden = !hit; n.textContent = hit ? `„${hit.title}“ gibt es schon.` : ""; });
  };
  form.oninput = () => {
    if (newStep === "code") return;
    const { code, website, ...values } = read();
    formDraft = { ...formDraft, ...values, step: newStep };
    dupe();
  };
  dupe();

  sheet.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === "close") closeRecipe();
    if (a === "choice") goStep("choice");
    if (a === "link" || a === "form" || a === "photo") {
      formDraft = { ...formDraft, step: a };
      goStep(a);
    }
  });
  const first = form.querySelector("input:not([type=hidden]):not(.feedback__trap), textarea");
  if (first && (newStep === "code" || newStep === "link")) first.focus();

  // Fotos: Vorschau mit ×, auf dem Handy bietet die Auswahl auch die Kamera an.
  const photoInput = form.querySelector("#photoInput");
  const renderPhotos = () => {
    const list = formDraft?.photos || [];
    const host = form.querySelector("#photoList");
    host.innerHTML = list.map((p, i) => `
      <figure class="newrecipe__photo">
        <img src="${p.thumb}" alt="Foto ${i + 1}">
        <button type="button" data-drop="${i}" aria-label="Foto ${i + 1} entfernen">×</button>
      </figure>`).join("");
    host.querySelectorAll("[data-drop]").forEach(b => b.onclick = () => {
      formDraft.photos.splice(+b.dataset.drop, 1);
      renderPhotos();
    });
    form.querySelector(".newrecipe__pick").hidden = list.length >= MAX_PHOTOS;
    form.querySelector("#pickLabel").textContent = list.length ? "Weiteres Foto" : "Foto aufnehmen oder auswählen";
  };
  if (photoInput) {
    renderPhotos();
    photoInput.onchange = async () => {
      const files = [...photoInput.files];
      photoInput.value = "";
      const room = MAX_PHOTOS - (formDraft?.photos?.length || 0);
      status.textContent = "Fotos werden vorbereitet …";
      let failed = false;
      for (const file of files.slice(0, room)) {
        try {
          const photo = await preparePhoto(file);
          formDraft = { ...formDraft, step: "photo", photos: [...(formDraft?.photos || []), photo] };
        } catch { failed = true; }
      }
      status.textContent = failed ? "Ein Bild ließ sich nicht öffnen."
        : files.length > room ? `Höchstens ${MAX_PHOTOS} Fotos – die übrigen wurden weggelassen.` : "";
      renderPhotos();
    };
  }

  form.onsubmit = async e => {
    e.preventDefault();
    if (newStep === "code") return checkCode(form, status);
    if (newStep === "link") return importLink(form, status);
    if (newStep === "form" || newStep === "text" || newStep === "photo") return submitNew(form, status, read());
  };
  sheet.scrollTop = 0;
}

async function checkCode(form, status) {
  const code = form.elements.code.value.trim();
  if (!code) { status.textContent = "Bitte den Zugangscode eintragen."; form.elements.code.focus(); return; }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  status.textContent = "Wird geprüft …";
  try {
    const { status: s } = await api({ action: "check", code });
    if (s === 200) {
      store.set(CODE_KEY, code);
      goStep(formDraft?.step && formDraft.step !== "code" ? formDraft.step : "choice");
      return;
    }
    status.textContent = s === 403 ? "Der Code stimmt nicht." : "Gerade nicht erreichbar. Bitte später nochmal versuchen.";
  } catch {
    status.textContent = "Gerade nicht erreichbar. Bitte später nochmal versuchen.";
  }
  button.disabled = false;
}

/* Gemerkter Code gilt nicht mehr (geändert): zurück zur Abfrage, das
   bisher Eingetippte bleibt in formDraft erhalten. */
function codeExpired() {
  store.set(CODE_KEY, "");
  goStep("code", "Der Zugangscode hat sich geändert. Bitte neu eingeben – dein Rezept bleibt erhalten.");
}

async function importLink(form, status) {
  const url = form.elements.url.value.trim();
  if (!/^https?:\/\/\S+\.\S+/i.test(url)) { status.textContent = "Bitte einen vollständigen Link einfügen, beginnend mit https://"; return; }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  status.textContent = "Rezept wird geholt …";
  let res;
  try { res = await api({ action: "import", code: store.get(CODE_KEY, ""), url }); }
  catch { res = { status: 0, data: {} }; }
  button.disabled = false;
  if (res.status === 403) return codeExpired();
  const d = res.data || {};
  if (res.status === 200 && d.ok) {
    const r = d.recipe;
    formDraft = {
      ...formDraft, step: "form", url, title: r.title, category: r.category,
      servings: r.servings || "", time: r.time || "",
      ingredients: r.ingredients.join("\n"), steps: r.steps.join("\n"), tips: "",
      source: r.source || url, imported: d.host,
    };
    // Aus Fließtext oder einer Archivkopie gelesen: genauer hinschauen lassen.
    goStep("form", r.fromText
      ? `Von ${d.host} aus dem Seitentext gelesen. Bitte Zutaten und Schritte genau prüfen und anpassen, wo nötig.`
      : d.archived
        ? `Von ${d.host} übernommen (gespeicherte Fassung der Seite). Bitte kurz prüfen und anpassen, wo nötig.`
        : `Von ${d.host} übernommen. Bitte kurz prüfen und anpassen, wo nötig.`);
    return;
  }
  if (res.status !== 200) { status.textContent = "Gerade nicht erreichbar. Bitte später nochmal versuchen."; return; }
  if (d.error === "url") { status.textContent = "Mit diesem Link kann die App nichts anfangen. Bitte den Link prüfen."; return; }
  // Kein lesbares Rezept: Text einfügen lassen, Quelle steht schon drin.
  formDraft = { ...formDraft, step: "text", url, source: d.source || url, imported: "" };
  const network = (d.host || "").replace(/\.[a-z]+$/, "");
  goStep("text", d.error === "social"
    ? `${network[0].toUpperCase() + network.slice(1)} gibt Rezepte nicht direkt heraus. Öffne den Beitrag, kopiere den Text und füge ihn hier ein.`
    : d.error === "pin"
      ? "Dieser Pin führt zu keiner Rezeptseite. Kopiere den Rezepttext und füge ihn hier ein."
      : d.error === "blocked"
        ? `${d.host} lässt die App nicht auf die Seite. Kopiere den Rezepttext von der Seite und füge ihn hier ein.`
        : `Auf ${d.host || "der Seite"} war kein Rezept zu finden, das die App lesen kann. Kopiere den Rezepttext von der Seite und füge ihn hier ein.`);
}

/* Fotos werden schon im Browser verkleinert: Handyfotos haben 3–8 MB, die
   Funktion nimmt höchstens 6 MB je Aufruf. 1600 px reichen zum Abtippen.
   Die kleine Fassung bleibt als Vorschau beim Entwurf auf dem Gerät. */
const MAX_PHOTOS = 4;
const MAX_UPLOAD = 5_400_000;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bild")); };
    img.src = url;
  });
}

function scaledJpeg(img, max, quality) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

async function preparePhoto(file) {
  const img = await loadImage(file);
  return { full: scaledJpeg(img, 1600, .82), thumb: scaledJpeg(img, 360, .7) };
}

async function submitNew(form, status, data) {
  const mode = newStep;   // "form", "text" oder "photo"
  const photos = mode === "photo" ? (formDraft?.photos || []) : [];
  const missing = !data.title.trim() ? "title"
    : mode === "text" ? (data.text.trim().length < 20 ? "text" : null)
    : mode === "photo" ? (photos.length ? null : "photo")
    : !splitLines(data.ingredients).length ? "ingredients" : !splitLines(data.steps).length ? "steps" : null;
  if (missing) {
    status.textContent = { title: "Bitte einen Titel eintragen.", text: "Bitte den Rezepttext einfügen.",
      photo: "Bitte mindestens ein Foto hinzufügen.",
      ingredients: "Bitte mindestens eine Zutat eintragen.", steps: "Bitte mindestens einen Schritt eintragen." }[missing];
    (form.elements[missing] || form.querySelector(".newrecipe__pick"))?.focus();
    return;
  }
  if (photos.reduce((n, p) => n + p.full.length, 0) > MAX_UPLOAD) {
    status.textContent = "Die Fotos sind zusammen zu groß. Bitte eins weglassen.";
    return;
  }
  const id = slugify(data.title);
  if (RECIPES.some(r => r.id === id) || drafts.some(d => d.id === id)) {
    status.textContent = "Ein Rezept mit diesem Titel gibt es schon. Bitte anders benennen.";
    form.elements.title.focus();
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  status.textContent = photos.length ? "Wird eingereicht, Fotos werden hochgeladen …" : "Wird eingereicht …";
  const typed = mode === "form";
  const draft = {
    id, title: data.title.trim(), category: data.category,
    servings: typed ? parseInt(data.servings, 10) || 0 : 0, time: typed ? parseInt(data.time, 10) || 0 : 0,
    ingredients: typed ? splitLines(data.ingredients) : [], steps: typed ? splitLines(data.steps) : [],
    tips: typed ? splitLines(data.tips) : [], text: mode === "text" ? data.text.trim() : "",
    photos: photos.map(p => p.thumb),
    source: data.source.trim(), note: data.note.trim(), from: data.from.trim(),
    imported: typed ? (formDraft?.imported || "") : "",
    submittedAt: Date.now(), status: "failed",
  };
  store.set(FROM_KEY, draft.from);
  const result = await sendDraft(draft, store.get(CODE_KEY, ""), data.website, photos.map(p => p.full));
  button.disabled = false;
  if (result === "code") return codeExpired();
  if (result === "invalid") { status.textContent = "Das Rezept ist unvollständig. Bitte Titel und Inhalt prüfen."; return; }
  /* Fotos in voller Größe passen nicht in den Gerätespeicher. Scheitert das
     Senden, bleibt das Formular deshalb offen, statt einen Entwurf anzulegen,
     der sich nicht mehr vollständig nachsenden ließe. */
  if (result === "failed" && photos.length) {
    status.textContent = "Hat nicht geklappt – bitte gleich nochmal versuchen. Deine Angaben bleiben stehen.";
    return;
  }
  drafts.unshift(draft);
  saveDrafts();
  formDraft = null;
  closeRecipe();
  toast(result === "sent" ? `„${draft.title}“ eingereicht` : "Nicht gesendet – als Entwurf gespeichert");
}

/* Schickt einen Entwurf ab und setzt seinen Status. Rückgabe: "sent",
   "code" (Code falsch), "invalid" (Angaben fehlen) oder "failed" (kein Netz,
   Server nicht erreichbar – der Entwurf bleibt und kann erneut gesendet werden). */
async function sendDraft(draft, code, website = "", photos = []) {
  try {
    const { status } = await api({
      code, website, title: draft.title, category: draft.category,
      servings: draft.servings, time: draft.time, source: draft.source, from: draft.from, note: draft.note,
      imported: draft.imported || "", text: draft.text || "", photos,
      ingredients: draft.ingredients.join("\n"), steps: draft.steps.join("\n"), tips: draft.tips.join("\n"),
    });
    if (status === 403) return "code";
    if (status === 422) return "invalid";
    if (status < 200 || status >= 300) throw new Error(status);
    draft.status = "sent";
    return "sent";
  } catch {
    draft.status = "failed";
    return "failed";
  }
}

function renderDraft(id) {
  const d = drafts.find(x => x.id === id);
  if (!d) return;
  const sheet = $("#sheet");
  sheet.hidden = false;
  sheet.classList.remove("cook");
  sheet.style.setProperty("--accent", accent(d.category));
  const sent = d.status === "sent";
  const when = new Date(d.submittedAt).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
  sheet.innerHTML = `
    <div class="sheet__bar">
      <button class="icon-btn nowrap" data-act="close">←<span class="lbl"> Zurück</span></button>
      <div class="sheet__bar-actions">
        ${sent ? "" : `<button class="ghost-btn nowrap" data-act="resend">Erneut senden</button>`}
        <button class="ghost-btn nowrap" data-act="drop">Entfernen</button>
      </div>
    </div>
    <div class="sheet__wrap">
      <header class="sheet__head">
        <p class="sheet__eyebrow">${esc(d.category)} · ${sent ? `Entwurf vom ${when}, wartet auf Freigabe` : "Entwurf, noch nicht gesendet"}</p>
        <h1 class="sheet__title" id="sheetTitle">${esc(d.title)}</h1>
        <div class="spec">
          ${d.time ? `<div class="spec__cell"><span class="spec__k">Zeit</span><span class="spec__v">${d.time} min</span></div>` : ""}
          ${d.servings ? `<div class="spec__cell"><span class="spec__k">Portionen</span><span class="spec__v">${d.servings}</span></div>` : ""}
          ${d.ingredients.length ? `<div class="spec__cell"><span class="spec__k">Zutaten</span><span class="spec__v">${d.ingredients.length}</span></div>` : ""}
          ${d.source ? `<div class="spec__cell"><span class="spec__k">Quelle</span><span class="spec__v">${esc(d.source)}</span></div>` : ""}
        </div>
        <p class="draft__status" id="draftStatus" role="status"></p>
      </header>
      ${d.photos?.length ? `
      <div class="block">
        <h2 class="block__title">Fotos</h2>
        <div class="draft__photos">${d.photos.map((src, i) => `<img src="${src}" alt="Foto ${i + 1}">`).join("")}</div>
      </div>` : ""}
      ${d.text ? `
      <div class="block">
        <h2 class="block__title">Rezepttext</h2>
        <p class="draft__text">${esc(d.text)}</p>
      </div>` : ""}
      ${d.ingredients.length ? `
      <div class="cols">
        <div class="panel">
          <div class="block">
            <h2 class="block__title">Zutaten</h2>
            <ul class="draft__list">${d.ingredients.map(i => `<li>${esc(i)}</li>`).join("")}</ul>
          </div>
        </div>
        <div>
          <div class="block">
            <h2 class="block__title">Zubereitung</h2>
            <ol class="draft__list draft__list--steps">${d.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>
          </div>
          ${d.tips.length ? `<div class="block"><h2 class="block__title">Tipps</h2>
            <div class="tips">${d.tips.map(t => `<p class="tip"><span>${esc(t)}</span></p>`).join("")}</div></div>` : ""}
          ${d.note ? `<div class="block"><h2 class="block__title">Anmerkung</h2><p class="draft__note">${esc(d.note)}</p></div>` : ""}
        </div>
      </div>` : d.note ? `
      <div class="block"><h2 class="block__title">Anmerkung</h2><p class="draft__note">${esc(d.note)}</p></div>` : ""}
    </div>`;

  sheet.onclick = null;
  sheet.querySelectorAll("[data-act]").forEach(b => b.onclick = async () => {
    const a = b.dataset.act;
    if (a === "close") closeRecipe();
    if (a === "drop") {
      const index = drafts.indexOf(d);
      drafts.splice(index, 1);
      saveDrafts();
      closeRecipe();
      toast(`„${d.title}“ entfernt`, "Rückgängig", () => {
        drafts.splice(index, 0, d);
        saveDrafts();
        render();
      });
    }
    if (a === "resend") {
      const code = store.get(CODE_KEY, "");
      const status = sheet.querySelector("#draftStatus");
      b.disabled = true;
      status.textContent = "Wird eingereicht …";
      const result = code ? await sendDraft(d, code) : "code";
      saveDrafts();
      if (result === "sent") { renderDraft(id); toast(`„${d.title}“ eingereicht`); return; }
      b.disabled = false;
      status.textContent = result === "code" ? "Der gespeicherte Zugangscode stimmt nicht mehr. Bitte den Entwurf entfernen und neu einreichen."
        : result === "invalid" ? "Das Rezept ist unvollständig. Bitte entfernen und neu einreichen."
        : "Hat nicht geklappt – bitte später nochmal versuchen.";
    }
  });
  sheet.scrollTop = 0;
}

/* Bereich wechseln. Eigener Hash, damit der Zurück-Knopf des Handys aus dem
   Plan zurück in die Liste führt statt die App zu verlassen. */
function setView(view, skipHistory) {
  state.view = view;
  document.body.classList.toggle("view-plan", view === "plan");
  set("#menuview", n => { n.hidden = view !== "plan"; });
  set("#viewToggle", n => { n.firstChild.nodeValue = view === "plan" ? "Rezepte" : "Essensplan"; });
  // Titel und Knopf hießen im Plan beide "Rezepte" – der Titel sagt, wo man ist.
  set(".topbar__title", n => { n.textContent = view === "plan" ? "Essensplan" : "Rezepte"; });
  document.querySelectorAll("[data-view]").forEach(b =>
    b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  $("#rail")?.classList.remove("open");
  if (!skipHistory) {
    const target = view === "plan" ? "#/plan" : location.pathname + location.search;
    if (location.hash !== (view === "plan" ? "#/plan" : "")) history.pushState({ view }, "", target);
  }
  // Im Plan Eingeplantes trägt in der Liste sofort sein "geplant".
  if (view === "plan") renderMenu(); else render();
  window.scrollTo(0, 0);
}


/* =========================================================================
   Rezeptansicht
   ========================================================================= */
/* Wer beim Kochen kurz in ein anderes Rezept schaut, soll beim Zurückkommen
   seine Haken, Portionen und den Kochmodus wiederfinden. Gilt für die
   Sitzung, nicht dauerhaft – beim nächsten Kochen beginnt alles von vorn. */
const progress = new Map();

function saveProgress() {
  if (!state.open) return;
  progress.set(state.open, {
    variant: state.variant,
    servings: state.servings,
    checkedIng: new Set(state.checkedIng),
    checkedStep: new Set(state.checkedStep),
    cook: state.cook,
  });
}

/* servings: Portionen aus dem Essensplan, sonst die zuletzt eingestellten. */
function openRecipe(id, servings) {
  const r = RECIPES.find(x => x.id === id);
  if (!r) return;
  saveProgress();
  saveMenuProgress();
  state.menuCook = null;
  const saved = progress.get(id);
  state.open = id;
  state.panel = null;
  state.variant = saved ? saved.variant || 0 : 0;
  state.servings = servings || (saved ? saved.servings : (r.servings || 1));
  state.checkedIng = saved ? new Set(saved.checkedIng) : new Set();
  state.checkedStep = saved ? new Set(saved.checkedStep) : new Set();
  state.cook = saved ? saved.cook : false;
  if (state.cook) requestWakeLock();
  document.body.classList.add("locked");
  if (location.hash !== "#/r/" + id) history.pushState({ id }, "", "#/r/" + id);
  renderSheet();
}

function closeRecipe(pop) {
  if (!pop && state.open && history.state?.fromMenu) { history.back(); return; }
  saveProgress();
  saveMenuProgress();
  state.menuCook = null;
  state.open = null;
  state.panel = null;
  $("#sheet").hidden = true;
  $("#sheet").innerHTML = "";
  document.body.classList.remove("locked");
  releaseWakeLock();
  if (!pop) history.pushState({}, "", state.view === "plan" ? "#/plan" : location.pathname + location.search);
  if (state.view === "list") render();
  else renderMenu();
}

function renderSheet() {
  const r = RECIPES.find(x => x.id === state.open);
  if (!r) return;
  const factor = r.servings ? state.servings / r.servings : 1;
  const sheet = $("#sheet");
  sheet.hidden = false;
  sheet.classList.toggle("cook", state.cook);
  sheet.style.setProperty("--accent", accent(r.category));

  /* Zubereitungsvarianten ("Am Vortag vorbereiten" / "Am selben Tag"):
     Zutaten bleiben gleich, nur die Schritte wechseln. Gezählt, abgehakt und
     mit Timern versehen wird immer die gewählte Variante. */
  const variants = r.stepVariants || null;
  const vi = variants ? Math.min(state.variant || 0, variants.length - 1) : 0;
  const stepGroups = variants ? variants[vi].stepGroups : r.stepGroups;
  const totalSteps = stepGroups.reduce((n, g) => n + g.items.length, 0);
  const doneSteps = state.checkedStep.size;

  /* Auf dem Handy passen vier Knöpfe nicht in eine Zeile – die Leiste brach
     zweizeilig um und kostete beim Kochen dauerhaft Platz. Dort bleiben nur
     Zurück und Kochmodus sichtbar, der Rest liegt hinter "⋯". */
  sheet.innerHTML = `
    <div class="sheet__bar">
      <button class="icon-btn nowrap" data-act="close">←<span class="lbl"> Zurück</span></button>
      <div class="sheet__bar-actions">
        <button data-act="cook" class="ghost-btn nowrap" aria-pressed="${state.cook}">Kochmodus${totalSteps ? ` (${doneSteps}/${totalSteps})` : ""}</button>
        <button class="ghost-btn sheet__more" data-act="more" aria-expanded="false" aria-controls="sheetMenu" aria-label="Weitere Aktionen">⋯</button>
        <div class="sheet__menu" id="sheetMenu">
          <button data-act="menu" class="ghost-btn nowrap" aria-pressed="${inMenu(r.id, null)}">${planLabel(r)}</button>
          <a class="ghost-btn nowrap bring" href="${bringLink(r)}" target="_blank" rel="noopener">In Bring! öffnen</a>
          <button data-act="share" class="ghost-btn nowrap">Teilen</button>
        </div>
      </div>
    </div>
    <div class="sheet__wrap">
      <header class="sheet__head${r.image ? " sheet__head--illustrated" : ""}">
        ${r.image ? `<figure class="sheet__figure"><img src="${esc(r.image)}" alt="" decoding="async"></figure>` : ""}
        <!-- Oben nur Kategorie und Zeit. Portionen stehen am Regler, Zutaten
             in der Liste, kcal unter Nährwerte; Tags nur auf Karten und im
             Filter; Quelle unten. "Passt dazu" ist zugeklappt. -->
        <p class="sheet__eyebrow">${esc(r.category)}${r.time ? ` <span class="sheet__time">· ${r.time} min</span>` : ""}</p>
        <h1 class="sheet__title" id="sheetTitle">${esc(r.title)}</h1>
        ${lastCooked(r.id) ? `<p class="sheet__cooked">Zuletzt gekocht ${fmtAgo(lastCooked(r.id))}</p>` : ""}
        ${MENUS.filter(m => (r.menus || []).includes(m.name)).map(m => {
          const n = menuPlannedCount(m), all = n === m.recipes.length;
          return `
        <div class="menuline">
          <span class="menuline__text"><span class="menuline__k">Menü</span> ${esc(m.name)}
            <span class="menuline__n">· ${n && !all ? `${n}/${m.recipes.length} geplant` : `${m.recipes.length} Rezepte`}</span></span>
          <span class="menuline__btns">
            <button type="button" class="ghost-btn menuline__btn" data-plan-menu="${esc(m.name)}" aria-pressed="${all}"
              ${all ? `aria-label="Menü aus dem Essensplan nehmen"` : ""}>${all ? "Eingeplant ✓" : n ? "Rest einplanen" : "Ganzes Menü einplanen"}</button>
            <button type="button" class="ghost-btn menuline__btn" data-cook-menu="${esc(m.name)}">Menü kochen</button>
          </span>
        </div>`;
        }).join("")}
        ${(r.related || []).length ? `
        <details class="related">
          <summary class="related__label">Passt dazu <span class="related__count">${r.related.length}</span></summary>
          <nav class="related__list" aria-label="Passt dazu">
          ${r.related.map(x => `<a class="related__link" href="#/r/${encodeURIComponent(x.id)}" data-related="${esc(x.id)}">
            ${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" decoding="async">` : ""}<span>${esc(x.title)}</span></a>`).join("")}
          </nav>
        </details>` : ""}
      </header>

      <!-- Mobil stehen Zutaten und Schritte untereinander; die Zubereitung
           begann erst zwei Bildschirme tiefer. Die Sprungmarken kürzen das ab. -->
      <nav class="jump" aria-label="Abschnitte">
        <button data-jump="ingBlock">Zutaten</button>
        <button data-jump="stepBlock">Zubereitung</button>
        ${r.nutrition.length ? `<button data-jump="nutriBlock">Nährwerte</button>` : ""}
      </nav>

      <div class="cols">
        <div class="panel">
          <div class="block" id="ingBlock">
            <h2 class="block__title">Zutaten</h2>
            <div class="servings">
              <div>
                <div class="servings__label">Portionen</div>
                ${Math.abs(factor - 1) > .01 ? `<div class="factor">alle Mengen ×${fmtQty(factor)}</div>` : ""}
              </div>
              <div class="stepper">
                <button data-act="minus" aria-label="Weniger Portionen" ${state.servings <= 1 ? "disabled" : ""}>−</button>
                <span class="servings__val">${state.servings}</span>
                <button data-act="plus" aria-label="Mehr Portionen" ${state.servings >= 24 ? "disabled" : ""}>+</button>
              </div>
            </div>
            ${(r.ingredientNotes || []).map(n => `<p class="ing-note">${esc(n.replace(/^💡\s*/, ""))}</p>`).join("")}
            ${r.ingredientGroups.map((g, gi) => `
              <div class="igroup">
                ${g.name ? `<div class="igroup__name">${esc(g.name)}</div>` : ""}
                ${g.items.map((it, ii) => {
                  const key = gi + ":" + ii;
                  return `<button class="ing" data-ing="${key}" aria-pressed="${state.checkedIng.has(key)}">
                    <span class="ing__name">${esc(it.name)}</span>
                    <span class="ing__amt">${amountText(it.amount, factor)}</span>
                  </button>`;
                }).join("")}
              </div>`).join("")}
          </div>
        </div>

        <div>
          <div class="block" id="stepBlock">
            <h2 class="block__title">Zubereitung</h2>
            ${variants ? `
            <div class="variants" role="group" aria-label="Zubereitung wählen">
              ${variants.map((v, i) => `<button type="button" class="variants__btn" data-variant="${i}" aria-pressed="${i === vi}">${esc(v.name)}</button>`).join("")}
            </div>` : ""}
            ${stepGroups.map((g, gi) => `
              <div class="sgroup">
                ${g.name ? `<div class="sgroup__name">${esc(g.name)}</div>` : ""}
                ${g.items.map((s, ii) => {
                  const key = gi + ":" + ii;
                  return `<button class="step" data-step="${key}" aria-pressed="${state.checkedStep.has(key)}">
                    <span class="step__n"><span>${String(ii + 1).padStart(2, "0")}</span></span>
                    <span class="step__body">${s.label ? `<span class="step__label">${esc(s.label)}</span>` : ""}${stepText(s, factor)}</span>
                  </button>`;
                }).join("")}
              </div>`).join("")}
          </div>

          ${r.tips.length ? `
          <div class="block">
            <h2 class="block__title">Tipps</h2>
            <div class="tips">${r.tips.map(t => `<p class="tip"><span>${esc(t)}</span></p>`).join("")}</div>
          </div>` : ""}

          ${r.nutrition.length ? `
          <div class="block" id="nutriBlock">
            <h2 class="block__title">Nährwerte</h2>
            <table class="nutri">
              ${r.nutritionNote ? `<caption>${esc(r.nutritionNote)}</caption>` : ""}
              <tbody>${r.nutrition.map(n => `<tr><td>${esc(n.label)}</td><td>${esc(n.value)}</td></tr>`).join("")}</tbody>
            </table>
            ${r.portion ? `<p class="nutri__portion">1 ${esc(r.portion.label)} wiegt ca. ${r.portion.grams} g und hat ca. ${r.portion.kcal} kcal.</p>` : ""}
          </div>` : ""}

          ${r.source ? `<p class="sheet__source"><span class="spec__k">Quelle</span> ${esc(r.source)}</p>` : ""}

          <section class="feedback" id="feedback">
            <button class="ghost-btn" data-act="feedback-open">Änderung vorschlagen</button>
            <form class="feedback__form" id="feedbackForm" hidden>
              <p class="feedback__intro">Fehler gefunden oder eine Idee, wie es besser wird? Geht direkt an Marcel.</p>
              <label class="feedback__field">
                <span>Worum geht es?</span>
                <select name="art">
                  <option>Menge stimmt nicht</option>
                  <option>Schritt ist unklar</option>
                  <option>Zutat fehlt</option>
                  <option>Tipp oder Idee</option>
                  <option>Sonstiges</option>
                </select>
              </label>
              <label class="feedback__field">
                <span>Dein Vorschlag</span>
                <textarea name="nachricht" rows="4" required
                  placeholder="z. B. 300 g Nudeln sind für 2 Portionen zu viel"></textarea>
              </label>
              <label class="feedback__field">
                <span>Von (optional)</span>
                <input type="text" name="von" autocomplete="name" value="${esc(store.get(FROM_KEY, ""))}">
              </label>
              <label class="feedback__field" id="feedbackCode" ${store.get(CODE_KEY, "") ? "hidden" : ""}>
                <span>Zugangscode</span>
                <input type="password" name="code" autocomplete="off" autocapitalize="off">
              </label>
              <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="feedback__trap">
              <div class="feedback__actions">
                <button type="submit" class="ghost-btn">Abschicken</button>
                <span class="feedback__status" id="feedbackStatus" role="status"></span>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>`;

  /* Vorschläge landen als Datei im Repository (Branch "vorschlaege") und
     werden im Chat gemeinsam durchgegangen – nicht mehr über Netlify Forms.
     Wer schon einmal ein Rezept eingereicht hat, hat den Zugangscode
     gemerkt; sonst steht das Feld dafür im Formular. */
  const form = sheet.querySelector("#feedbackForm");
  if (form) {
    form.onsubmit = async e => {
      e.preventDefault();
      const status = sheet.querySelector("#feedbackStatus");
      const data = Object.fromEntries(new FormData(form));
      const code = store.get(CODE_KEY, "") || (data.code || "").trim();
      if (!data.nachricht.trim()) { status.textContent = "Bitte einen Vorschlag eintragen."; return; }
      if (!code) {
        set("#feedbackCode", n => { n.hidden = false; });
        status.textContent = "Bitte den Zugangscode eintragen.";
        form.elements.code.focus();
        return;
      }
      status.textContent = "Wird gesendet …";
      try {
        const res = await api({
          action: "feedback", code, website: data.website,
          recipe: r.title, recipeId: r.id, kind: data.art, message: data.nachricht, from: data.von,
        });
        if (res.status === 403) {
          store.set(CODE_KEY, "");
          set("#feedbackCode", n => { n.hidden = false; });
          status.textContent = "Der Zugangscode stimmt nicht.";
          form.elements.code.focus();
          return;
        }
        if (res.status !== 201 && res.status !== 200) throw new Error(res.status);
        store.set(CODE_KEY, code);
        store.set(FROM_KEY, (data.von || "").trim());
        form.elements.nachricht.value = "";
        set("#feedbackCode", n => { n.hidden = true; });
        status.textContent = "Danke, ist angekommen.";
      } catch {
        status.textContent = "Hat nicht geklappt – bitte später nochmal versuchen.";
      }
    };
  }

  sheet.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === "close") closeRecipe();
    if (a === "feedback-open") {
      const f = sheet.querySelector("#feedbackForm");
      f.hidden = !f.hidden;
      b.textContent = f.hidden ? "Änderung vorschlagen" : "Abbrechen";
      if (!f.hidden) f.querySelector("textarea").focus();
    }
    if (a === "cook") { state.cook = !state.cook; state.cook ? requestWakeLock() : releaseWakeLock(); renderSheet(); }
    if (a === "more") {
      const open = sheet.querySelector(".sheet__menu").classList.toggle("open");
      b.setAttribute("aria-expanded", String(open));
    }
    if (a === "share") shareRecipe(r);
    /* Einmal drücken plant das Rezept einzeln ein; ein zweites Mal nimmt
       diesen Eintrag wieder heraus. Einträge aus Menüs und archivierte
       bleiben unberührt. */
    if (a === "menu") {
      const open = planEntry(r.id, null);
      open ? menuRemove(open.id) : menuAdd(r.title, r.id, null, state.servings);
      renderMenu();
      b.setAttribute("aria-pressed", String(inMenu(r.id, null)));
      b.textContent = planLabel(r);
    }
    if (a === "plus" || a === "minus") {
      state.servings = Math.min(24, Math.max(1, state.servings + (a === "plus" ? 1 : -1)));
      renderSheet();
      sheet.querySelectorAll(".ing__amt em, .step__amt").forEach(n => n.classList.add("flash"));
    }
  });
  /* Das Menü hinter "⋯" schließt bei jedem Tipp daneben – und nach jeder
     Aktion darin, damit es nicht offen über dem Rezept stehen bleibt. */
  sheet.onclick = e => {
    const m = sheet.querySelector(".sheet__menu.open");
    if (!m || e.target.closest('[data-act="more"]')) return;
    m.classList.remove("open");
    sheet.querySelector('[data-act="more"]')?.setAttribute("aria-expanded", "false");
  };
  sheet.querySelectorAll("[data-jump]").forEach(b => b.onclick = () => {
    const target = sheet.querySelector("#" + b.dataset.jump);
    const bar = sheet.querySelector(".sheet__bar");
    if (target) sheet.scrollTo({
      top: target.getBoundingClientRect().top + sheet.scrollTop - (bar ? bar.offsetHeight : 0) - 12,
      behavior: "smooth",
    });
  });
  // Andere Zubereitung: Haken gehören zur alten Variante, Position bleibt.
  sheet.querySelectorAll("[data-variant]").forEach(b => b.onclick = () => {
    const i = Number(b.dataset.variant);
    if (i === vi) return;
    state.variant = i;
    state.checkedStep.clear();
    // Der Umschalter bleibt dort stehen, wo er angetippt wurde.
    const before = b.getBoundingClientRect().top;
    renderSheet();
    const now = sheet.querySelector(".variants");
    if (now) sheet.scrollTop += now.getBoundingClientRect().top - before;
  });
  /* Einmal tippen plant das Menü (oder den Rest) ein; ist alles geplant,
     nimmt derselbe Knopf es wieder heraus – wie "Einplanen" beim Rezept. */
  sheet.querySelectorAll("[data-plan-menu]").forEach(b => b.onclick = () => {
    const top = sheet.scrollTop;
    const back = () => { if (state.open) { renderSheet(); sheet.scrollTop = top; } };
    const m = MENUS.find(x => x.name === b.dataset.planMenu);
    if (m && menuPlanned(m)) unplanMenu(m.name, back);
    else planWholeMenu(b.dataset.planMenu, back);
  });
  sheet.querySelectorAll("[data-cook-menu]").forEach(b => b.onclick = () => openMenuCook(b.dataset.cookMenu));
  // Verwandtes Rezept öffnen; "Zurück" führt wieder hierher.
  sheet.querySelectorAll("[data-related]").forEach(a => a.onclick = e => {
    e.preventDefault();
    openRecipe(a.dataset.related);
  });
  sheet.querySelectorAll("[data-ing]").forEach(b => b.onclick = () => {
    const k = b.dataset.ing;
    state.checkedIng.has(k) ? state.checkedIng.delete(k) : state.checkedIng.add(k);
    b.setAttribute("aria-pressed", String(state.checkedIng.has(k)));
  });
  sheet.querySelectorAll(".step__time").forEach(el => {
    const fire = e => {
      e.stopPropagation();
      e.preventDefault();
      startTimer(Number(el.dataset.seconds), `${timerLabel(el, r)} · ${el.textContent.trim()}`);
      el.classList.add("step__time--running");
    };
    el.onclick = fire;
    el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") fire(e); };
  });

  sheet.querySelectorAll("[data-step]").forEach(b => b.onclick = () => {
    const k = b.dataset.step;
    state.checkedStep.has(k) ? state.checkedStep.delete(k) : state.checkedStep.add(k);
    b.setAttribute("aria-pressed", String(state.checkedStep.has(k)));
    const btn = sheet.querySelector('[data-act="cook"]');
    if (btn && totalSteps) btn.textContent = `Kochmodus (${state.checkedStep.size}/${totalSteps})`;
  });
  sheet.scrollTop = 0;
}

/* =========================================================================
   Menü kochen
   Alle Gänge eines Menüs auf einer Seite, als ein durchgehender Ablauf:
   erst alles, was vorher erledigt werden kann (Vortag, bei Teig auch früher),
   dann der Essenstag. Am Essenstag kommt zuerst, was warten kann (Dessert,
   Dips, Gebäck), danach die warmen Gerichte – das längste zuerst, damit alles
   ungefähr gleichzeitig fertig wird. Mengen laufen über eine Personenzahl
   für das ganze Menü. Fortschritt gilt wie beim Rezept für die Sitzung.
   ========================================================================= */
const menuProgress = new Map();
const VORTAG = /vortag/i;
const WAITS = new Set(["Dessert", "Snack", "Backen"]);

function saveMenuProgress() {
  const c = state.menuCook;
  if (c) menuProgress.set(c.name, { ...c, checked: new Set(c.checked), ing: new Set(c.ing) });
}

function openMenuCook(name) {
  const m = MENUS.find(x => x.name === name);
  if (!m) return;
  saveProgress();
  saveMenuProgress();
  const saved = menuProgress.get(name);
  const planned = m.recipes.filter(r => inMenu(r.id, m.name)).map(r => r.id);
  const main = m.recipes.find(r => r.category === "Hauptspeise") || m.recipes[0];
  state.open = null;
  state.panel = null;
  state.menuCook = saved || {
    name,
    dishes: planned.length ? planned : m.recipes.map(r => r.id),
    persons: planEntry(main.id, m.name)?.servings || main.servings || 4,
    // Vorbereiten am Vortag, wenn ein Gang das ohnehin als Standard vorsieht.
    ahead: m.recipes.some(r => VORTAG.test(r.stepVariants?.[0]?.name || "")),
    checked: new Set(), ing: new Set(), cook: false,
  };
  if (state.menuCook.cook) requestWakeLock();
  document.body.classList.add("locked");
  const hash = "#/m/" + encodeURIComponent(name);
  if (location.hash !== hash) history.pushState({ menu: name }, "", hash);
  renderMenuCook();
  $("#sheet").scrollTop = 0;
}

function menuCookPlan(c, m) {
  const dishes = m.recipes.filter(r => c.dishes.includes(r.id));
  const groupsOf = r => {
    const vs = r.stepVariants;
    if (!vs) return r.stepGroups;
    const i = vs.findIndex(v => VORTAG.test(v.name) === c.ahead);
    return vs[i < 0 ? 0 : i].stepGroups;
  };
  const order = [...dishes].sort((a, b) =>
    (WAITS.has(b.category) - WAITS.has(a.category)) || (b.time || 0) - (a.time || 0));
  const before = [], day = [], after = [];
  order.forEach(r => {
    const gs = groupsOf(r);
    const days = gs.map(g => /^Tag (\d+)/i.exec(g.name || "")).filter(Boolean).map(x => +x[1]);
    const last = days.length ? Math.max(...days) : 0;
    gs.forEach((g, gi) => {
      // Tee, Kaffee …: kommt erst nach dem Essen und bleibt aus dem Zeitplan heraus.
      if (/^Nach dem Essen/i.test(g.name || "")) { after.push({ r, g, gi, ahead: 0 }); return; }
      const t = /^Tag (\d+)/i.exec(g.name || "");
      const ahead = VORTAG.test(g.name || "") ? 1 : t ? last - +t[1] : 0;
      (ahead > 0 ? before : day).push({ r, g, gi, ahead });
    });
  });
  before.sort((a, b) => b.ahead - a.ahead);
  return { dishes, before, day, after };
}

/* ---------- Verschachteln am Essenstag ----------
   Jeder Schritt bekommt eine grobe Dauer: Arbeitszeit (geschätzt aus der
   Textlänge plus Zeiten wie "12 Minuten braten") und Wartezeit (Zeiten, bei
   denen man nichts tun muss: backen, köcheln, ruhen, vorheizen, kühlen …).
   Eine Zeitangabe gilt als Arbeit, wenn direkt davor oder danach ein Verb
   steht, bei dem man dabeibleibt. Während ein Gang wartet, geht es mit dem
   nächsten weiter; endet die Wartezeit, kommt der Gang als Erstes wieder
   dran (der Ofen klingelt). Warme Gänge starten so spät, dass sie ungefähr
   mit dem längsten zusammen fertig werden; was warten kann, kommt zuerst.
   Ohne Wartezeiten ergibt das von selbst den Ablauf Gang für Gang. */
const ACTIVE_NEAR = /\b(braten|anbraten|kneten|rühren|verrühren|grillen|schlagen|dünsten|anschwitzen|karamellisieren|wenden|mixen|pürieren|anrösten)\b/i;
const LONG_WAIT = /\b(einige|ein paar|mehrere) Stunden\b|über Nacht/i;

function stepTiming(s) {
  const parts = s.parts || [];
  const text = s.text || "";
  let active = Math.min(12, 2 + text.length / 70), wait = 0, oven = 0;
  parts.forEach((p, i) => {
    if (p.type !== "time") return;
    const near = q => q.filter(x => x.type !== "amount").map(x => x.value || "").join("");
    const before = near(parts.slice(Math.max(0, i - 2), i)).slice(-30);
    const after = near(parts.slice(i + 1, i + 4)).slice(0, 30);
    const min = (p.seconds || 0) / 60;
    if (ACTIVE_NEAR.test(before) || ACTIVE_NEAR.test(after)) active += min;
    else {
      wait += min;
      // Belegt den Ofen nur, was darin gart – nicht das Ruhen danach.
      if (OVEN_USE.test(after) || (OVEN_USE.test(before) && !/ruhen|abkühlen|ziehen/i.test(after))) oven += min;
    }
  });
  if (!wait && LONG_WAIT.test(text)) wait = 180;
  return {
    active, wait, oven,
    preheat: /(Back)?[Oo]fen[^.]{0,50}vorheizen/.test(text),
    parallel: /^(Inzwischen|Währenddessen|In der Zwischenzeit)\b/.test(text),
  };
}

const OVEN_USE = /\b(backen|rösten|glasieren|garen|überbacken)\b|(im|in den) (Back)?[Oo]fen/i;

/* Ofentemperatur eines Gangs als Ober-/Unterhitze-Wert (Umluft ≈ +20 °C),
   samt Text für Hinweise. Ohne Angabe: unbekannt. */
function ovenSetting(r) {
  // Alle Varianten durchsuchen: beim Aufwärmen steht die Temperatur oft nur im Vortagsteil.
  for (const s of allStepGroups(r).flatMap(g => g.items)) {
    const m = /(\d{2,3})\s*°C\s*(Umluft|Ober-\s*\/\s*Unterhitze|O\/U)?/.exec(s.text || "");
    if (m && /[Oo]fen|Umluft|Unterhitze/.test(s.text)) {
      const fan = /Umluft/.test(m[2] || "");
      return { eq: +m[1] + (fan ? 20 : 0), label: `${m[1]} °C ${fan ? "Umluft" : "Ober-/Unterhitze"}` };
    }
  }
  return null;
}

function scheduleDay(day) {
  const byDish = new Map();
  day.forEach(({ r, g, gi }) => {
    if (!byDish.has(r.id)) byDish.set(r.id, { r, steps: [] });
    g.items.forEach((s, ii) => byDish.get(r.id).steps.push({ s, key: `${r.id}|${gi}|${ii}`, t: stepTiming(s) }));
  });
  const sum = list => list.reduce((n, st) => n + st.t.active + st.t.wait, 0);
  const D = [...byDish.values()].map(d => ({ ...d, i: 0, waiting: false, cold: WAITS.has(d.r.category), len: sum(d.steps) }));
  const longest = Math.max(0, ...D.map(d => d.len));
  /* Kurze Gerichte, die sofort auf den Tisch müssen (gebratener Halloumi),
     kommen ganz zum Schluss und am Stück – sonst werden sie kalt, während ein
     anderer Gang dazwischenfunkt. */
  D.forEach(d => { d.last = d.len <= 25 && /sofort servieren/i.test(d.steps[d.steps.length - 1]?.s.text || ""); });
  const held = (d, left) => d.last && left.some(o => !o.last);
  D.forEach(d => { d.readyAt = d.cold ? 0 : Math.max(0, longest - d.len - 5); });

  /* Es gibt einen Backofen. Gänge mit ähnlicher Temperatur (±20 °C) teilen
     ihn auf zwei Schienen; sonst wartet der zweite Gang, bis der Ofen frei
     ist, und stellt ihn dann um. Ist der Ofen schon heiß, entfällt das
     Vorheizen. */
  D.forEach(d => { d.oven = ovenSetting(d.r); });
  let t = 0, cur = null, grillOn = false;
  let oven = null;  // { d, until, set } – zuletzt eingestellter Gang und bis wann er drin ist
  // Ohne Temperaturangabe passt sich ein Gang dem an, was gerade läuft.
  const fits = (a, b) => !a || !b || Math.abs(a.eq - b.eq) <= 20;
  const needsOven = st => st.t.oven > 0 || st.t.preheat;
  const ovenFreeAt = d => {
    const st = d.steps[d.i];
    if (!needsOven(st) || !oven || oven.d === d || oven.until <= t || fits(oven.set, d.oven)) return 0;
    return oven.until;
  };
  const out = [];
  const GRILL_PRE = /(Grill|Plancha)[^.]{0,60}vorheizen|vorheizen[^.]{0,40}(Grill|Plancha)/i;
  for (let guard = 0; guard < 500; guard++) {
    const left = D.filter(d => d.i < d.steps.length);
    if (!left.length) break;
    const ready = left.filter(d => !held(d, left) && (d.readyAt <= t || (d.waiting && d.steps[d.i].t.parallel)) && !ovenFreeAt(d));
    if (!ready.length) { t = Math.min(...left.filter(d => !held(d, left)).map(d => Math.max(d.readyAt, ovenFreeAt(d)))); continue; }
    const resumed = ready.filter(d => d.waiting && d.readyAt <= t).sort((a, b) => a.readyAt - b.readyAt)[0];
    const pick = resumed || (cur && ready.includes(cur) ? cur
      : ready.sort((a, b) => (b.cold - a.cold) || sum(b.steps.slice(b.i)) - sum(a.steps.slice(a.i)))[0]);
    const st = pick.steps[pick.i++];
    const text = st.s.text || "";
    let note = "";
    /* Der Grill wird nur einmal vorgeheizt. */
    if (GRILL_PRE.test(text)) {
      if (grillOn) { st.t = { ...st.t, active: 1, wait: 0 }; note = "Der Grill ist schon an – nur prüfen, ob er heiß genug ist."; }
      grillOn = true;
    }
    if (needsOven(st)) {
      const other = oven && oven.d !== pick ? oven : null;
      const busy = other && other.until > t;
      const shared = busy && fits(other.set, pick.oven);
      if (st.t.preheat && other) {
        const was = other.set ? ` (${other.set.label})` : "";
        if (fits(other.set, pick.oven)) note = `Der Ofen ist schon heiß${was} – nicht neu vorheizen${busy ? `, „${pick.r.title}“ kommt mit hinein` : ""}.`;
        else if (pick.oven) note = `Den Ofen jetzt auf ${pick.oven.label} umstellen.`;
      } else if (st.t.oven && shared) {
        note = `Zusammen mit „${other.d.r.title}“ im Ofen – auf eine zweite Schiene.`;
      }
      const until = t + st.t.active + st.t.oven;
      if (shared) oven.until = Math.max(oven.until, until);
      else oven = { d: pick, set: pick.oven || (other && other.set), until: st.t.oven ? until : t };
      if (st.t.oven && shared) oven.d = oven.until === until ? pick : oven.d;
    }
    out.push({ r: pick.r, st, at: t, resumed: pick === resumed, note });
    t += st.t.active;
    if (st.t.wait) { pick.readyAt = Math.max(pick.readyAt, t + st.t.wait); pick.waiting = true; }
    else if (!st.t.parallel) { pick.readyAt = t; pick.waiting = false; }
    cur = pick;
  }
  const end = Math.max(t, ...D.map(d => d.readyAt));
  /* Ein Zeitpunkt, an dem ein anderer Gang gerade wartet → "währenddessen" */
  out.forEach((x, i) => {
    x.during = out.slice(0, i).some(y => y.r !== x.r && y.st.t.wait && y.at + y.st.t.active + y.st.t.wait > x.at);
  });
  const switches = out.filter((x, i) => i && x.r !== out[i - 1].r).length;
  return { out, end, interleaved: switches > D.length - 1 };
}

const fmtDur = min => {
  min = Math.max(5, Math.round(min / 5) * 5);
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} Std.${m ? ` ${m} Min.` : ""}` : `${m} Min.`;
};
const fmtAt = min => { min = Math.round(min / 5) * 5; return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`; };

function renderMenuCook() {
  const c = state.menuCook;
  const m = c && MENUS.find(x => x.name === c.name);
  if (!m) return;
  const sheet = $("#sheet");
  sheet.hidden = false;
  sheet.classList.toggle("cook", c.cook);
  sheet.style.setProperty("--accent", "var(--ink)");
  const { dishes, before, day, after } = menuCookPlan(c, m);
  const factor = r => r.servings ? c.persons / r.servings : 1;
  const total = before.concat(day, after).reduce((n, x) => n + x.g.items.length, 0);
  const done = [...c.checked].filter(k => dishes.some(r => k.startsWith(r.id + "|"))).length;
  const canAhead = m.recipes.some(r => (r.stepVariants || []).some(v => VORTAG.test(v.name)));

  const stepBtn = (r, s, key, n, note = "") =>
    `<button class="step" data-mstep="${esc(key)}" data-rid="${esc(r.id)}" aria-pressed="${c.checked.has(key)}">
      <span class="step__n"><span>${String(n).padStart(2, "0")}</span></span>
      <span class="step__body">${s.label ? `<span class="step__label">${esc(s.label)}</span>` : ""}${stepText(s, factor(r))}${note}</span>
    </button>`;
  const dot = r => `<span class="mcook__dot" style="--accent:${accent(r.category)}"></span>`;

  /* Essenstag als ein verschachtelter Ablauf; Gruppenkopf bei jedem Wechsel
     des Gangs, mit ungefährer Uhrzeit ab Start. */
  const dayPhase = (title, items) => {
    if (!items.length) return "";
    const { out, end, interleaved } = scheduleDay(items);
    let html = "", n = 0, prev = null, prevEnd = 0, open = false;
    out.forEach((x, i) => {
      const gap = x.at - prevEnd;
      if (i && gap >= 10) {
        html += `${open ? "</div>" : ""}<p class="mcook__pause">Pause · ca. ${fmtDur(gap)}</p>`;
        open = false;
      }
      if (!open || prev.r !== x.r) {
        const tag = x.resumed && prev && prev.r !== x.r ? "weiter" : x.during && prev && prev.r !== x.r ? "währenddessen" : "";
        html += `${open ? "</div>" : ""}<div class="sgroup">
          <div class="sgroup__name mcook__group">${dot(x.r)}${esc(x.r.title)}
            ${tag ? `<span class="mcook__when">· ${tag}</span>` : ""}
            ${interleaved ? `<span class="mcook__at">${fmtAt(x.at)}</span>` : ""}</div>`;
        open = true;
      }
      n += 1;
      const w = x.st.t.wait;
      const note = (x.note ? `<span class="mcook__wait mcook__wait--hint">${esc(x.note)}</span>` : "") +
        (interleaved && w >= 5 && i < out.length - 1
          ? `<span class="mcook__wait">läuft ca. ${fmtDur(w)}${out[i + 1].r !== x.r &&
              out[i + 1].at < x.at + x.st.t.active + w ? " – inzwischen weiter" : ""}</span>` : "");
      html += stepBtn(x.r, x.st.s, x.st.key, n, note);
      prev = x;
      prevEnd = x.at + x.st.t.active;
    });
    return `<div class="phase">
      <h3 class="phase__title">${title}</h3>
      <p class="mcook__start">Beginnen ca. ${fmtDur(end)} vor dem Essen${interleaved ? " · Wartezeiten sind für die anderen Gänge genutzt" : ""}.</p>
      ${html}${open ? "</div>" : ""}
    </div>`;
  };

  const phase = (heading, items) => {
    let title = heading;
    if (!items.length) return "";
    let n = 0;
    // Nur Vortag: Überschrift "Am Vortag". Mischen sich Tage, steht er je Gang dabei.
    const mixed = items.some(x => x.ahead > 1);
    if (title === "Vorbereiten" && !mixed) title = "Am Vortag";
    const when = a => a > 1 ? `${a} Tage vorher` : a === 1 && mixed ? "am Vortag" : "";
    return `<div class="phase">
      <h3 class="phase__title">${title}</h3>
      ${items.map(({ r, g, gi, ahead }) => `
        <div class="sgroup">
          <div class="sgroup__name mcook__group" style="--accent:${accent(r.category)}">
            <span class="mcook__dot"></span>${esc(r.title)}${when(ahead) ? ` <span class="mcook__when">· ${when(ahead)}</span>` : ""}
          </div>
          ${g.items.map((s, ii) => {
            const key = `${r.id}|${gi}|${ii}`;
            n += 1;
            return `<button class="step" data-mstep="${esc(key)}" data-rid="${esc(r.id)}" aria-pressed="${c.checked.has(key)}">
              <span class="step__n"><span>${String(n).padStart(2, "0")}</span></span>
              <span class="step__body">${s.label ? `<span class="step__label">${esc(s.label)}</span>` : ""}${stepText(s, factor(r))}</span>
            </button>`;
          }).join("")}
        </div>`).join("")}
    </div>`;
  };

  sheet.innerHTML = `
    <div class="sheet__bar">
      <button class="icon-btn nowrap" data-mact="close">←<span class="lbl"> Zurück</span></button>
      <div class="sheet__bar-actions">
        <button data-mact="cook" class="ghost-btn nowrap" aria-pressed="${c.cook}">Kochmodus${total ? ` (${done}/${total})` : ""}</button>
      </div>
    </div>
    <div class="sheet__wrap mcook">
      <header class="sheet__head">
        <p class="sheet__eyebrow">Menü <span class="sheet__time">· ${dishes.length} ${dishes.length === 1 ? "Gang" : "Gänge"}</span></p>
        <h1 class="sheet__title">${esc(m.name)}</h1>
        <div class="mcook__dishes" role="group" aria-label="Gänge auswählen">
          ${m.recipes.map(r => `<button type="button" class="dish" data-mdish="${esc(r.id)}" aria-pressed="${c.dishes.includes(r.id)}">${esc(r.title)}</button>`).join("")}
        </div>
        <div class="mcook__controls">
          <div class="servings">
            <div><div class="servings__label">Personen</div></div>
            <div class="stepper">
              <button data-mact="minus" aria-label="Weniger Personen" ${c.persons <= 1 ? "disabled" : ""}>−</button>
              <span class="servings__val">${c.persons}</span>
              <button data-mact="plus" aria-label="Mehr Personen" ${c.persons >= 24 ? "disabled" : ""}>+</button>
            </div>
          </div>
          ${canAhead ? `
          <div class="variants" role="group" aria-label="Ablauf wählen">
            <button type="button" class="variants__btn" data-ahead="1" aria-pressed="${c.ahead}">Mit Vortag</button>
            <button type="button" class="variants__btn" data-ahead="0" aria-pressed="${!c.ahead}">Alles am selben Tag</button>
          </div>` : ""}
        </div>
      </header>

      <nav class="jump" aria-label="Abschnitte">
        <button data-jump="ingBlock">Zutaten</button>
        <button data-jump="stepBlock">Ablauf</button>
      </nav>

      <div class="cols">
        <div class="panel">
          <div class="block" id="ingBlock">
            <h2 class="block__title">Zutaten</h2>
            ${dishes.map(r => `
            <details class="mcook__ing" style="--accent:${accent(r.category)}">
              <summary><span class="mcook__dot"></span>${esc(r.title)}
                <span class="mcook__n">${r.ingredientGroups.reduce((n, g) => n + g.items.length, 0)}</span></summary>
              ${r.ingredientGroups.map((g, gi) => `
                <div class="igroup">
                  ${g.name ? `<div class="igroup__name">${esc(g.name)}</div>` : ""}
                  ${g.items.map((it, ii) => {
                    const key = `${r.id}|${gi}:${ii}`;
                    return `<button class="ing" data-ming="${esc(key)}" aria-pressed="${c.ing.has(key)}">
                      <span class="ing__name">${esc(it.name)}</span>
                      <span class="ing__amt">${amountText(it.amount, factor(r))}</span>
                    </button>`;
                  }).join("")}
                </div>`).join("")}
              <button type="button" class="ghost-btn mcook__open" data-mopen="${esc(r.id)}">Ganzes Rezept öffnen</button>
            </details>`).join("")}
          </div>
        </div>

        <div>
          <div class="block" id="stepBlock">
            <h2 class="block__title">Ablauf</h2>
            ${phase("Vorbereiten", before)}
            ${dayPhase(before.length ? "Am Essenstag" : "Kochen", day)}
            ${phase("Nach dem Essen", after)}
          </div>
          ${dishes.length > 1 ? `
          <div class="block">
            <h2 class="block__title">Auf den Tisch</h2>
            <ol class="mcook__serve">${dishes.map(r => `<li><span class="mcook__k">${esc(r.category)}</span> ${esc(r.title)}</li>`).join("")}</ol>
          </div>` : ""}
        </div>
      </div>
    </div>`;

  const keepScroll = fn => { const top = sheet.scrollTop; fn(); renderMenuCook(); sheet.scrollTop = top; };
  sheet.querySelectorAll("[data-mact]").forEach(b => b.onclick = () => {
    const a = b.dataset.mact;
    if (a === "close") closeRecipe();
    if (a === "cook") keepScroll(() => { c.cook = !c.cook; c.cook ? requestWakeLock() : releaseWakeLock(); });
    if (a === "plus" || a === "minus") keepScroll(() => {
      c.persons = Math.min(24, Math.max(1, c.persons + (a === "plus" ? 1 : -1)));
    });
  });
  sheet.querySelectorAll("[data-mdish]").forEach(b => b.onclick = () => {
    const id = b.dataset.mdish;
    if (c.dishes.includes(id)) {
      if (c.dishes.length === 1) return;  // ein Gang bleibt immer
      c.dishes = c.dishes.filter(x => x !== id);
    } else c.dishes = [...c.dishes, id];
    keepScroll(() => {});
  });
  sheet.querySelectorAll("[data-ahead]").forEach(b => b.onclick = () => {
    const v = b.dataset.ahead === "1";
    if (v === c.ahead) return;
    const before = b.getBoundingClientRect().top;
    c.ahead = v;
    c.checked.clear();
    renderMenuCook();
    const now = sheet.querySelector("[data-ahead]");
    if (now) sheet.scrollTop += now.getBoundingClientRect().top - before;
  });
  // "Zurück" im Rezept führt dann wieder in den Menü-Ablauf.
  sheet.querySelectorAll("[data-mopen]").forEach(b => b.onclick = () => {
    openRecipe(b.dataset.mopen);
    history.replaceState({ id: b.dataset.mopen, fromMenu: true }, "", location.hash);
  });
  sheet.querySelectorAll("[data-jump]").forEach(b => b.onclick = () => {
    const target = sheet.querySelector("#" + b.dataset.jump);
    const bar = sheet.querySelector(".sheet__bar");
    if (target) sheet.scrollTo({
      top: target.getBoundingClientRect().top + sheet.scrollTop - (bar ? bar.offsetHeight : 0) - 12,
      behavior: "smooth",
    });
  });
  sheet.querySelectorAll("[data-ming]").forEach(b => b.onclick = () => {
    const k = b.dataset.ming;
    c.ing.has(k) ? c.ing.delete(k) : c.ing.add(k);
    b.setAttribute("aria-pressed", String(c.ing.has(k)));
  });
  sheet.querySelectorAll(".step__time").forEach(el => {
    const r = RECIPES.find(x => x.id === el.closest("[data-rid]")?.dataset.rid);
    const fire = e => {
      e.stopPropagation();
      e.preventDefault();
      startTimer(Number(el.dataset.seconds), `${timerLabel(el, r || { title: m.name })} · ${el.textContent.trim()}`);
      el.classList.add("step__time--running");
    };
    el.onclick = fire;
    el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") fire(e); };
  });
  sheet.querySelectorAll("[data-mstep]").forEach(b => b.onclick = () => {
    const k = b.dataset.mstep;
    c.checked.has(k) ? c.checked.delete(k) : c.checked.add(k);
    b.setAttribute("aria-pressed", String(c.checked.has(k)));
    const n = [...c.checked].filter(x => dishes.some(r => x.startsWith(r.id + "|"))).length;
    const btn = sheet.querySelector('[data-mact="cook"]');
    if (btn && total) btn.textContent = `Kochmodus (${n}/${total})`;
  });
}

/* =========================================================================
   Kleinkram
   ========================================================================= */

/* Teilen über das Teilen-Menü des Handys; wo es das nicht gibt (Desktop),
   landet der Link in der Zwischenablage. */
async function shareRecipe(r) {
  const url = location.origin + location.pathname + "#/r/" + encodeURIComponent(r.id);
  if (navigator.share) {
    try { await navigator.share({ title: r.title, url }); } catch { /* abgebrochen */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link kopiert");
  } catch {
    toast(url);
  }
}

/* Kurze Meldung am unteren Rand, optional mit einer Aktion ("Rückgängig"). */
let toastTimer;
function toast(message, actionLabel, action) {
  const host = $("#toast");
  if (!host) return;
  clearTimeout(toastTimer);
  host.innerHTML = `<span>${esc(message)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ""}`;
  host.hidden = false;
  const btn = host.querySelector("button");
  if (btn) btn.onclick = () => { host.hidden = true; clearTimeout(toastTimer); action(); };
  toastTimer = setTimeout(() => { host.hidden = true; }, actionLabel ? 6000 : 2500);
}


/* =========================================================================
   Küchentimer

   Mehrere Timer gleichzeitig, weil Nudeln und Sauce selten gleich lang
   brauchen. Die Restzeit wird aus dem Zielzeitpunkt berechnet, nicht
   heruntergezählt: Android drosselt Timer im Hintergrund, ein Zähler würde
   nachgehen, ein Zeitstempel nicht.
   Signal bewusst ohne Benachrichtigungs-Berechtigung: Ton, Vibration und
   sichtbare Leiste reichen, wenn das Handy ohnehin in der Küche liegt.
   ========================================================================= */
// Eigene Symbole statt Unicode-Zeichen: Android rendert ▶ und ❙❙ als bunte
// Emoji, was in der schwarzen Leiste fehl am Platz wirkt.
const ICON_PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="3" width="3" height="10" rx="1"/><rect x="9" y="3" width="3" height="10" rx="1"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6l8-4.8z"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

const timers = [];
let timerTick = null;
let swReady = null;

/* Benachrichtigungen laufen über einen Service Worker, weil Android den
   Notification-Konstruktor in Seiten sperrt. Die Erlaubnis wird erst beim
   ersten Timer erfragt – ein Dialog gleich beim Öffnen der App wäre aufdringlich
   und würde meistens abgelehnt. */
function ensureNotifications() {
  if (!("serviceWorker" in navigator)) return;
  if (!swReady) swReady = navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .catch(() => null);
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
}

function scheduleNotification(timer) {
  if (!swReady || Notification?.permission !== "granted") return;
  swReady.then(reg => reg?.active?.postMessage({
    type: "timer", id: timer.id, at: timer.endsAt, label: timer.label,
    icon: "icons/icon-192.png",
  })).catch(() => {});
}

function cancelNotification(id) {
  if (!swReady) return;
  swReady.then(reg => reg?.active?.postMessage({ type: "abbrechen", id })).catch(() => {});
}

function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/* Lange Rezepttitel kürzen – in der Timerleiste zählt, welcher Timer gemeint
   ist, nicht der vollständige Name. */
function shortTitle(text, max = 22) {
  text = String(text);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.5 ? cut.slice(0, space) : cut).trim() + "…";
}

/* Ein Timer heißt nach dem, was gerade passiert – nicht nach dem Rezept.
   Laufen zwei Timer im selben Gericht, wäre der Rezeptname zweimal dasselbe.
   Drei Quellen in dieser Reihenfolge: der Titel des Schritts, das Tätigkeitswort
   neben der Zeitangabe, sonst die Schrittnummer. */
const COOK_VERBS = /\b(backen|kochen|köcheln|garen|ziehen|ruhen|rösten|anrösten|braten|anbraten|simmern|marinieren|gehen|quellen|einweichen|abkühlen|grillen|dünsten|anschwitzen|durchziehen|räuchern|einkochen|eindicken|stehen|auftauen|antrocknen|schmelzen)\b/i;

function timerLabel(el, recipe) {
  const step = el.closest(".step");
  const heading = step?.querySelector(".step__label")?.textContent?.trim();
  if (heading) return shortTitle(heading, 24);

  const rest = (step?.textContent || "").split(el.textContent).pop() || "";
  const verb = rest.match(COOK_VERBS);
  if (verb) return verb[1][0].toUpperCase() + verb[1].slice(1).toLowerCase();

  const no = step?.querySelector(".step__n")?.textContent?.trim();
  return no ? `Schritt ${Number(no)}` : shortTitle(recipe.title, 24);
}

function startTimer(seconds, label) {
  if (timers.length >= 4) timers.shift();
  timers.push({
    id: Date.now() + Math.random(), label,
    endsAt: Date.now() + seconds * 1000,
    paused: false, remaining: seconds * 1000, done: false,
  });
  requestWakeLock();
  ensureNotifications();
  scheduleNotification(timers[timers.length - 1]);
  renderTimers();
  if (!timerTick) timerTick = setInterval(renderTimers, 500);
}

function togglePause(id) {
  const t = timers.find(x => x.id === id);
  if (!t || t.done) return;
  if (t.paused) {
    t.endsAt = Date.now() + t.remaining;
    t.paused = false;
    scheduleNotification(t);
  } else {
    t.remaining = Math.max(0, t.endsAt - Date.now());
    t.paused = true;
    cancelNotification(t.id);
  }
  renderTimers();
}

function stopTimer(id) {
  cancelNotification(id);
  const i = timers.findIndex(t => t.id === id);
  if (i > -1) timers.splice(i, 1);
  renderTimers();
  if (!timers.length && timerTick) { clearInterval(timerTick); timerTick = null; releaseWakeLock(); }
}

function alarm() {
  try { navigator.vibrate?.([400, 200, 400, 200, 600]); } catch {}
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.5, 1].forEach(offset => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.35);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset); osc.stop(ctx.currentTime + offset + 0.4);
    });
  } catch {}
}

function renderTimers() {
  const host = $("#timers");
  if (!host) return;
  timers.forEach(t => {
    if (!t.done && !t.paused && t.endsAt - Date.now() <= 0) { t.done = true; alarm(); }
  });
  host.hidden = timers.length === 0;
  // Meldungen ("Rückgängig") rücken über die Timerleiste statt darunter.
  document.documentElement.style.setProperty("--timers-h", host.hidden ? "0px" : host.offsetHeight + 8 + "px");
  host.innerHTML = timers.map(t => {
    const left = (t.paused ? t.remaining : t.endsAt - Date.now()) / 1000;
    return `<div class="timer${t.done ? " timer--done" : ""}${t.paused ? " timer--paused" : ""}">
      <span class="timer__time">${t.done ? "fertig" : fmtClock(left)}</span>
      <span class="timer__label">${esc(t.label)}</span>
      ${t.done ? "" : `<button class="timer__btn" data-pause="${t.id}"
        aria-label="${t.paused ? "Timer fortsetzen" : "Timer anhalten"}">${t.paused ? ICON_PLAY : ICON_PAUSE}</button>`}
      <button class="timer__btn" data-stop="${t.id}" aria-label="Timer löschen">${ICON_CLOSE}</button>
    </div>`;
  }).join("");
  host.querySelectorAll("[data-stop]").forEach(b =>
    b.onclick = () => stopTimer(Number(b.dataset.stop)));
  host.querySelectorAll("[data-pause]").forEach(b =>
    b.onclick = () => togglePause(Number(b.dataset.pause)));
}

let wakeLock = null;
async function requestWakeLock() {
  try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch { /* egal */ }
}
function releaseWakeLock() { try { wakeLock?.release(); } catch {} wakeLock = null; }

/* ---------- Events ---------- */
let searchTimer;
const setQuery = raw => {
  state.q = fold(raw.trim());
  Object.assign(state, parseQuery(raw));
  render();
};
$("#search").addEventListener("input", e => {
  clearTimeout(searchTimer);
  const v = e.target.value;
  searchTimer = setTimeout(() => setQuery(v), 110);
});
/* Auf dem Handy verdeckt die Tastatur die halbe Seite. Solange das Suchfeld
   aktiv ist, rücken Überschrift und Kategorien weg und die Treffer direkt
   unter das Feld. Enter schließt die Tastatur, damit man die Liste sieht. */
$("#search").addEventListener("focus", () => document.body.classList.add("searching"));
$("#search").addEventListener("blur", () => document.body.classList.remove("searching"));
$("#search").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); setQuery(e.target.value); e.target.blur(); }
  if (e.key === "Escape" && e.target.value) { e.stopPropagation(); e.target.value = ""; setQuery(""); }
});
set("#searchClear", n => n.addEventListener("click", () => {
  const input = $("#search");
  input.value = "";
  setQuery("");
  input.focus();
}));
$("#sort").addEventListener("change", e => { state.sort = e.target.value; render(); });
set("#newRecipe", n => n.addEventListener("click", openForm));
$("#timeRange").addEventListener("input", e => { state.maxTime = +e.target.value; render(); });
set("#viewToggle", n => n.addEventListener("click", () =>
  setView(state.view === "plan" ? "list" : "plan")));
document.querySelectorAll("[data-view]").forEach(b =>
  b.addEventListener("click", () => setView(b.dataset.view)));

/* Ein Feld für beides: Steht im Feld der Titel eines Rezepts, wird es
   verknüpft (Klick im Plan öffnet es). Alles andere landet als freier Text. */
set("#menuAdd", form => form.addEventListener("submit", e => {
  e.preventDefault();
  const input = $("#menuInput");
  const typed = input.value.trim();
  const hit = RECIPES.find(r => fold(r.title) === fold(typed));
  menuAdd(hit ? hit.title : typed, hit ? hit.id : null);
  input.value = "";
  renderMenu();
  input.focus();
}));

$("#filterToggle").addEventListener("click", e => {
  const open = $("#rail").classList.toggle("open");
  e.currentTarget.setAttribute("aria-expanded", String(open));
  renderActiveFilters(sorted(RECIPES.filter(matches)).length);
});
set("#railDone", n => n.addEventListener("click", () => {
  $("#rail").classList.remove("open");
  set("#filterToggle", t => t.setAttribute("aria-expanded", "false"));
  render();
  window.scrollTo(0, 0);
}));

/* Android friert Zeitgeber im Hintergrund ein. Kommt die Seite zurück, wird
   deshalb sofort nachgerechnet: abgelaufene Timer melden sich dann hier, auch
   wenn während der Sperre nichts passiert ist. */
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && timers.length) {
    renderTimers();
    if (wakeLock === null) requestWakeLock();
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "/" && document.activeElement !== $("#search")) { e.preventDefault(); $("#search").focus(); }
  if (e.key === "Escape" && (state.open || state.panel || state.menuCook)) closeRecipe();
});

/* Adresse → Ansicht: Rezept, Entwurf oder das Formular für ein neues Rezept. */
function openFromHash() {
  const m = location.hash.match(/^#\/r\/(.+)$/);
  if (m) { openRecipe(decodeURIComponent(m[1])); return true; }
  const mc = location.hash.match(/^#\/m\/(.+)$/);
  if (mc && MENUS.some(x => x.name === decodeURIComponent(mc[1]))) { openMenuCook(decodeURIComponent(mc[1])); return true; }
  const e = location.hash.match(/^#\/e\/(.+)$/);
  if (e && drafts.some(d => d.id === decodeURIComponent(e[1]))) { openDraft(decodeURIComponent(e[1])); return true; }
  if (location.hash === "#/neu") { openForm(); return true; }
  return false;
}

/* Teilen-Ziel auf Android (share_target im Manifest): Ein Link aus Chrome oder
   Instagram landet als ?title=&text=&url= hier. Viele Apps schreiben den Link
   in "text" statt "url". Mit gemerktem Zugangscode wird das Rezept sofort
   geholt, sonst fragt die App erst nach dem Code. */
function takeShared() {
  const p = new URLSearchParams(location.search);
  if (!["title", "text", "url"].some(k => p.has(k))) return false;
  history.replaceState({}, "", location.pathname);
  const text = p.get("text") || "";
  const url = ((p.get("url") || "").match(/https?:\/\/[^\s<>"]+/) || text.match(/https?:\/\/[^\s<>"]+/) || [""])[0];
  const rest = text.replace(url, "").trim();
  if (!url && !rest) return false;
  formDraft = url
    // Längerer Begleittext ist meist das Rezept selbst (Instagram).
    ? { step: "link", url, ...(rest.length > 80 ? { text: rest } : {}) }
    : { step: "text", text: rest, title: (p.get("title") || "").slice(0, 120) };
  openForm();
  if (url && newStep === "link") $("#newRecipeForm").requestSubmit();
  return true;
}

window.addEventListener("popstate", () => {
  if (openFromHash()) return;
  if (state.open || state.panel || state.menuCook) closeRecipe(true);
  setView(location.hash === "#/plan" ? "plan" : "list", true);
});

/* ---------- Start ----------
   Chrome stellt beim Wiederherstellen eines Tabs die Werte von Eingabefeldern
   wieder her – ohne ein Event auszulösen. Sicht und Zustand liefen dadurch
   auseinander. Deshalb beim Aufruf alle Eingaben ausdrücklich auf Standard
   setzen, damit garantiert kein Filter aktiv ist. */
function resetFilters() {
  state.q = ""; state.terms = []; state.not = []; state.typed = {}; state.cat = null; state.maxTime = 120; state.sort = "title";
  state.tags.clear();
  set("#search", n => { n.value = ""; });
  set("#timeRange", n => { n.value = 120; });
  set("#sort", n => { n.value = "title"; });
}

set("#resetBtn", n => n.addEventListener("click", () => { resetFilters(); render(); }));

resetFilters();
set("#recipeNames", n => {
  n.innerHTML = RECIPES.map(r => `<option value="${esc(r.title)}">`).join("");
});
render();
renderMenu();
setView(location.hash === "#/plan" ? "plan" : "list", true);
if (!takeShared()) openFromHash();

})();
