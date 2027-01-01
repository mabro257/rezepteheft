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
    ...(r.stepVariants || []).map(v => v.name),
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
    steps: fold([...(r.stepVariants || []).map(v => v.name), ...allStepGroups(r).flatMap(g => g.items.map(s => s.label + " " + s.text))].join(" ")),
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
  menuCook: null       // geöffnete Ansicht für mehrere Gerichte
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

/* ---------- Begriffe erklären ----------
   [Titel, Muster, Erklärung]. Unterstrichen wird je Seite nur die erste
   Stelle; termsSeen wird vor jedem Zeichnen geleert. Nur Begriffe aufnehmen,
   die in den Rezepten vorkommen. */
const TERMS = [
  ["Glasig dünsten", "glasig(?: (?:an)?dünsten| braten)?", "Bei mittlerer Hitze in etwas Fett garen, bis die Stücke weich und leicht durchsichtig sind. Sie sollen nicht braun werden."],
  ["Anschwitzen", "(?:mit)?anschwitzen", "Bei mittlerer Hitze kurz in Fett garen und dabei rühren, ohne dass etwas braun wird."],
  ["Dünsten", "(?:an|mit)?dünsten", "Bei niedriger bis mittlerer Hitze in wenig Fett oder Flüssigkeit garen, ohne dass etwas braun wird."],
  ["Anrösten", "(?:an|mit)rösten", "Bei kräftiger Hitze kurz braten und dabei rühren, bis es duftet und etwas Farbe bekommt. Gewürze und Tomatenmark brennen schnell an, dafür genügen etwa 30 Sekunden bis eine Minute."],
  ["Ablöschen", "ablöschen", "Flüssigkeit in die heiße Pfanne oder den heißen Topf gießen und den Bratensatz vom Boden lösen. Er gibt der Soße Geschmack."],
  ["Scharf anbraten", "scharf anbraten", "Bei hoher Hitze kurz braten, bis die Außenseite braun ist. Die Pfanne vorher gut erhitzen und nicht zu voll machen."],
  ["Köcheln", "(?:mit)?köcheln", "Leicht kochen lassen: Es steigen nur kleine Blasen auf, es sprudelt nicht. Dafür nach dem Aufkochen die Hitze verringern."],
  ["Simmern", "simmern", "Knapp unter dem Siedepunkt garen. Nur ab und zu steigt eine kleine Blase auf."],
  ["Andicken", "andickt", "Die Soße wird beim Kochen dickflüssiger, weil Wasser verdampft oder Stärke bindet. Sie ist so weit, wenn sie am Löffel haften bleibt."],
  ["Karamellisieren", "karamellisier(?:en|t)", "Zucker wird durch Hitze goldbraun und schmeckt dann kräftiger. Gut beobachten, zu dunkel wird er bitter."],
  ["Glasieren", "glasieren", "Mit einer süßen oder butterigen Flüssigkeit überziehen und erhitzen, bis die Oberfläche glänzt."],
  ["Unterheben", "unterheben", "Mit einem Löffel oder Teigschaber vorsichtig von unten nach oben mischen, nicht kräftig rühren. So bleibt die Masse locker und nichts zerfällt."],
  ["Steif schlagen", "steif schlagen", "So lange schlagen, bis feste Spitzen stehen bleiben, wenn du den Rührbesen herausziehst. Schüssel und Rührbesen müssen fettfrei sein."],
  ["Al dente", "al dente", "Gar, aber in der Mitte noch leicht fest. Am besten 1–2 Minuten vor Ende der Packungszeit probieren."],
  ["Quellen lassen", "(?:aus)?quellen", "Stehen lassen, bis die Flüssigkeit aufgesogen ist. Dabei wird die Zutat weich und größer."],
  ["Ausdampfen", "ausdampfen", "Nach dem Abgießen kurz offen stehen lassen, damit restliches Wasser verdampft."],
  ["Marinieren", "marinieren", "Mit einer gewürzten Flüssigkeit mischen, damit der Geschmack einzieht."],
  ["Antrocknen", "antrocknen", "Kurz offen liegen lassen, bis sich die Oberfläche nicht mehr klebrig anfühlt."],
  ["Abrieb", "Abrieb|Zitronenabrieb", "Die fein geriebene äußere Schale von Zitrone, Limette oder Orange. Nur die farbige Schicht abreiben, das Weiße darunter ist bitter. Am besten unbehandelte Früchte nehmen und heiß abwaschen."],
  ["Hobeln", "(?:darüber)?hobeln", "Mit einem Gemüsehobel, einer Reibe oder einem Sparschäler in sehr dünne Scheiben schneiden."],
  ["Teigling", "Teiglinge?", "Ein abgeteiltes und geformtes Stück Teig vor dem Backen."],
  ["Nudelwasser", "Nudelwasser|Kochwasser", "Das Wasser, in dem die Nudeln gekocht haben. Es enthält Stärke und verbindet Soße und Nudeln. Vor dem Abgießen eine Tasse davon aufheben."],
  ["Ober-/Unterhitze", "Ober-/Unterhitze", "Der Ofen heizt von oben und unten, ohne Gebläse. Ersatzweise Umluft nehmen und etwa 20 °C weniger einstellen."],
  ["Umluft", "Umluft|Heißluft", "Ein Gebläse verteilt die Hitze im Ofen. Ersatzweise Ober-/Unterhitze nehmen und etwa 20 °C mehr einstellen."],
  ["Grillfunktion", "Grillfunktion|Grillstufe", "Der Ofen heizt nur von oben und sehr stark. Gut beobachten, das Essen wird in wenigen Minuten braun."],
  ["Plancha", "Plancha", "Eine glatte, heiße Grillplatte. Geeignet für alles, was durch den Rost fallen würde. Eine schwere Pfanne geht auch."],
  ["Indirekte Hitze", "indirekte Zone", "Ein Bereich auf dem Grill, unter dem kein Brenner an ist. Dort gart das Essen langsamer und verbrennt nicht."],
  ["Räucherbox", "Räucherbox", "Eine kleine Metallbox für Holzchips. Sie kommt auf den heißen Brenner und gibt Rauchgeschmack ab."],
  ["Berbere", "Berbere", "Scharfe Gewürzmischung aus Äthiopien und Eritrea, mit Chili, Ingwer und Bockshornklee."],
  ["Baharat", "Baharat", "Warme, milde Gewürzmischung aus der arabischen Küche, meist mit Pfeffer, Kreuzkümmel, Koriander, Zimt und Nelken."],
  ["Ras el Hanout", "Ras el Hanout", "Marokkanische Mischung aus vielen Gewürzen, zum Beispiel Kreuzkümmel, Koriander, Zimt und Kardamom."],
  ["Zataar", "Zataar", "Orientalische Mischung aus Thymian oder wildem Majoran, Sesam, Sumach und Salz. Schmeckt würzig und leicht säuerlich."],
  ["Dukkah", "Dukkah", "Ägyptische Mischung aus gerösteten Nüssen, Sesam und Gewürzen, grob gemahlen. Zum Darüberstreuen."],
  ["Harissa", "Harissa", "Scharfe Chilipaste aus Nordafrika, mit Knoblauch und Kreuzkümmel. Gibt es auch als Gewürzpulver."],
  ["Sambal Oelek", "Sambal Oelek", "Scharfe indonesische Paste aus zerstoßenen Chilis und Salz."],
  ["Ajvar", "Ajvar", "Paste aus gerösteter Paprika, oft mit Aubergine. Gibt es mild und scharf."],
  ["Tahini", "Tahini?", "Mus aus gemahlenem Sesam. Vor dem Benutzen umrühren, weil sich das Öl oben absetzt."],
  ["Misopaste", "Misopaste", "Salzige Paste aus fermentierten Sojabohnen. Möglichst erst am Ende zugeben und nicht lange kochen."],
  ["Tempeh", "Tempeh", "Fester Block aus fermentierten Sojabohnen mit nussigem Geschmack. Wird meist gebraten oder gebacken."],
  ["Edamame", "Edamame", "Unreif geerntete, grüne Sojabohnen. Gibt es meist tiefgekühlt."],
  ["Labneh", "Labneh", "Frischkäse aus Joghurt, der lange abgetropft ist."],
  ["Burrata", "Burrata", "Käse aus Mozzarella mit einem weichen, sahnigen Kern."],
  ["Hefeflocken", "Hefeflocken", "Inaktive Hefe mit würzigem, käseähnlichem Geschmack. Sie lässt Teig nicht aufgehen."],
  ["Panko", "Panko(?:mehl)?", "Grobes japanisches Paniermehl. Es wird knuspriger als normales."],
  ["Linkslauf", "Linkslauf", "Das Messer dreht rückwärts. So wird umgerührt, ohne dass die Stücke zerkleinert werden."],
  ["Mantı", "Mantı?", "Kleine gefüllte Teigtaschen aus der Türkei."],
];
const TERM_RE = new RegExp(`(?<![\\p{L}])(?:${TERMS.map(t => `(${t[1]})`).join("|")})(?![\\p{L}])`, "gu");
const termsSeen = new Set();
function withTerms(text) {
  let out = "", at = 0;
  for (const m of String(text).matchAll(TERM_RE)) {
    const i = m.slice(1).findIndex(x => x !== undefined);
    if (termsSeen.has(i)) continue;
    termsSeen.add(i);
    out += `${esc(text.slice(at, m.index))}<span class="step__term" role="button" tabindex="0" data-term="${i}" aria-label="${esc(m[0])}, Begriff erklären">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(text.slice(at));
}
/* Vor allen anderen Klicks: Der Schritt darunter soll nicht abgehakt werden. */
function termTap(e) {
  const el = e.target.closest?.("[data-term]");
  if (!el || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
  e.stopPropagation();
  e.preventDefault();
  const [title, , text] = TERMS[el.dataset.term];
  const d = $("#planAsk");
  d.innerHTML = `<h2 id="planAskTitle">${esc(title)}</h2><p class="ask__text">${esc(text)}</p><button type="button">Schließen</button>`;
  d.onclick = x => { if (x.target === d || x.target.closest("button")) d.close(); };
  d.showModal();
}
["click", "keydown"].forEach(type => $("#sheet").addEventListener(type, termTap, true));

/* Schritt-Text mit mitskalierten Mengen. Die Stücke kommen aus build.py:
   'text' bleibt wie es ist, 'amount' wird mit dem Portionsfaktor gerechnet.
   'added' heißt: die Menge stand nicht im Originaltext, sondern kommt aus der
   Zutatenliste – sie braucht deshalb ein Leerzeichen zum folgenden Wort. */
function stepText(step, factor) {
  const parts = step.parts || [{ type: "text", value: step.text }];
  return parts.map(p => {
    if (p.type === "text") return withTerms(p.value);
    if (p.type === "item") return `<span class="step__item">${withTerms(p.value)}</span>`;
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
  // Ist etwas immer im Haus, stellt die Einkaufsseite die Liste zusammen.
  if (homeList().length) return shopLink([{ items: [recipeItem(r, clampPortions(state.servings || r.servings || 1))] }]);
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
    bewertung: (a, b) => ratingRank(a) - ratingRank(b) || a.title.localeCompare(b.title, "de"),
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

/* Kleine Symbole am Ende der Angabenzeile, nur mit Anmeldung: Bewertung
   (bei mehreren Personen der Durchschnitt) und Freigabe für Vorschläge. */
const AUTO_ICON = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="3" width="12.4" height="11.2" rx="2"/><path d="M5 1.5v3M11 1.5v3M5.2 9.4l2 2 3.8-4"/></svg>`;
function cardMarks(id) {
  if (!signedIn()) return "";
  const l = allRatings(id), n = l.length ? Math.round(l.reduce((a, b) => a + b) / l.length) : 0;
  return (n ? `<span class="card__stars" role="img" aria-label="Bewertung: ${ratingText(id)}" title="${ratingText(id)}">${"★".repeat(n)}${"☆".repeat(3 - n)}</span>` : "") +
    (plan.auto[id] ? `<span class="card__auto" role="img" aria-label="In automatischen Vorschlägen" title="In automatischen Vorschlägen">${AUTO_ICON}</span>` : "");
}
const refreshMarks = () => document.querySelectorAll(".card[data-id]").forEach(c => {
  c.querySelector(".card__marks").innerHTML = cardMarks(c.dataset.id);
});

function card(r, missing = []) {
  const c = el("article", "card");
  c.dataset.id = r.id;
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  const hint = state.terms.length ? hitHint(r, missing) : "";
  c.innerHTML = `
    ${r.image ? `<figure class="card__figure"><img src="${esc(r.image)}" alt="" loading="lazy" decoding="async"></figure>` : ""}
    <div class="card__body">
    <h3 class="card__title">${mark(r.title)}${onPlan(r.id) ? ` <span class="card__onmenu">geplant</span>` : ""}</h3>
    ${hint ? `<p class="card__hit">${hint}</p>` : ""}
    ${missing.length ? `<p class="card__missing">es fehlt: ${missing.map(t => esc(state.typed[t] || t)).join(", ")}</p>` : ""}
    <p class="card__spec">
      <span>${r.time} min</span>
      ${r.kcal ? `<span class="card__sep">/</span><span>${r.kcal} kcal<span class="card__per">/100 g</span></span>` : ""}
      <span class="card__marks">${cardMarks(r.id)}</span>
    </p>
    ${state.sort === "lange" && lastCooked(r.id) ? `<p class="card__cooked">zuletzt gekocht ${fmtAgo(lastCooked(r.id))}</p>` : ""}
    </div>`;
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

   Eigener Bereich neben der Rezeptliste. Geplant werden Mahlzeiten: ein oder
   mehrere Gerichte, die zusammen eingekauft und gekocht werden. Ein Gericht
   ist ein Rezept mit eigener Portionszahl oder nur ein Text ("Pizza
   bestellen"). Kein Datum, keine Wochentage: geplant wird, was es demnächst
   gibt, nicht wann. Die erste Mahlzeit ist die nächste.

   Gespeichert wird im Browser dieses Geräts. Wer angemeldet ist, gleicht den
   Plan zusätzlich mit seinem Haushalt ab (Abschnitt "Konto").

   plan = {
     meals: [{ id, set?, step, items: [{ id, t, n? }] }],   set = Menüname
     past:  [{ …, at }],                                    neueste zuerst
     menus: [{ id, set, step: 0, items }],                  eigene Menüs, set = Name
     ratings: { "<Rezept>|<Person>": 1 bis 3 },             Person = E-Mail des Kontos
     auto: { "<Rezept>": 1 },                               für automatische Vorschläge freigegeben
     home: { "<Zutat>": 1 },                                immer im Haus, kommt nicht auf die Einkaufsliste
   }
   step: 0 geplant, 1 Zutaten an Bring! gesendet, 2 Kochen gestartet.
   Freie Texte haben eine id mit "frei:" und keine Portionen (n).
   ========================================================================= */
const PLAN_KEY = "essensplan.v2";
const OLD_PLAN_KEY = "essensplan.v1";   // flache Liste bis Dezember 2026
const MAX_DISHES = 9;                   // je Mahlzeit – mehr zeigt das Bild nicht
const MAX_PORTIONS = 24;
const FREE = "frei:";

const BY_ID = new Map(RECIPES.map(r => [r.id, r]));
const newId = () => "m" + Date.now() + Math.round(Math.random() * 1e4);
const recipeOf = it => BY_ID.get(it.id);
const titleOf = it => recipeOf(it)?.title || it.t || it.id;
const portionsOf = it => it.n || recipeOf(it)?.servings || 1;
const clampPortions = n => Math.min(MAX_PORTIONS, Math.max(1, n));
const recipeItem = (r, n) => ({ id: r.id, t: r.title, n: n || r.servings || 1 });
const freeItem = text => ({ id: FREE + text, t: text });

/* Einmalige Übernahme der alten Liste: Einträge desselben Menüs werden eine
   Mahlzeit, einzelne je eine eigene. Die alte Liste bleibt unangetastet. */
function fromOldPlan(old) {
  const meals = [], past = [], groups = new Map();
  (Array.isArray(old) ? old : []).forEach(e => {
    if (!e || !(e.title || e.recipe)) return;
    const r = BY_ID.get(e.recipe);
    const item = r ? recipeItem(r, e.servings) : freeItem(e.title || e.recipe);
    const key = e.menu ? `${e.menu}|${e.cooked ? new Date(e.cookedAt || 0).toDateString() : ""}` : "";
    let m = key && groups.get(key);
    if (!m || m.items.length >= MAX_DISHES) {
      m = { id: newId() + meals.length + past.length, step: 0, items: [], bought: true };
      if (e.menu) m.set = e.menu;
      if (key) groups.set(key, m);
      if (e.cooked) m.at = e.cookedAt || 0;
      (e.cooked ? past : meals).push(m);
    }
    if (!m.items.some(i => i.id === item.id)) m.items.push(item);
    if (e.cooked) m.at = Math.max(m.at, e.cookedAt || 0);
    if (r && !e.bought) m.bought = false;
  });
  meals.concat(past).forEach(m => {
    if (m.bought && !m.at && m.items.some(recipeOf)) m.step = 1;
    delete m.bought;
  });
  return { meals, past: past.sort((a, b) => b.at - a.at) };
}

let plan = store.get(PLAN_KEY, null);
if (!plan || !Array.isArray(plan.meals) || !Array.isArray(plan.past)) {
  plan = fromOldPlan(store.get(OLD_PLAN_KEY, []));
  store.set(PLAN_KEY, plan);
}
if (!Array.isArray(plan.menus)) plan.menus = [];
if (!plan.ratings || typeof plan.ratings !== "object") plan.ratings = {};
if (!plan.auto || typeof plan.auto !== "object") plan.auto = {};
if (!plan.home || typeof plan.home !== "object") plan.home = {};
const planFrom = s => ({ meals: s.meals, past: s.past, menus: s.menus, ratings: s.ratings, auto: s.auto, home: s.home });
const savePlan = () => { store.set(PLAN_KEY, plan); refreshMarks(); queueSync(); };
const onPlan = id => plan.meals.some(m => m.items.some(i => i.id === id));

/* Wann ein Rezept zuletzt gekocht wurde. Eigener Speicher statt "Zuletzt
   gekocht": Dort verschwindet ein Eintrag beim Entfernen. */
const COOKED_KEY = "gekocht.v1";
let cookedLog = store.get(COOKED_KEY, null);
if (!cookedLog || typeof cookedLog !== "object") {
  cookedLog = {};
  plan.past.forEach(m => m.items.forEach(i => {
    if (recipeOf(i)) cookedLog[i.id] = Math.max(cookedLog[i.id] || 0, m.at || 0);
  }));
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

/* ---------- Bewertung ----------
   Nur mit Anmeldung. Drei Stufen, jede Person für sich; ein zweiter Tipp nimmt
   sie zurück. */
const RATINGS = [[3, "Sehr gut"], [2, "Gut"], [1, "Solide"]];
const me = () => konto.email || "";
const myRating = id => plan.ratings[`${id}|${me()}`] || 0;
/* Nur wer aktuell zum Haushalt gehört, zählt. */
const otherRatings = id => (konto.members || []).filter(p => p !== me())
  .map(p => [p, plan.ratings[`${id}|${p}`]]).filter(x => x[1]);
const allRatings = id => !signedIn() ? [] : [myRating(id), ...otherRatings(id).map(x => x[1])].filter(Boolean);
const ratingLabel = n => RATINGS.find(x => x[0] === n)?.[1] || "";
const ratingText = id => [...new Set(allRatings(id))].sort((a, b) => b - a).map(ratingLabel).join(" / ");
/* Bestes zuerst, Unbewertetes am Ende. */
function ratingRank(r) {
  const l = allRatings(r.id);
  return l.length ? -l.reduce((a, b) => a + b) / l.length : 0;
}
const rateButtons = (id, title) => `<span class="rate" role="group" aria-label="Deine Bewertung: ${esc(title)}">${
  RATINGS.map(([n, label]) => `<button type="button" data-rate="${esc(id)}" data-n="${n}" aria-pressed="${myRating(id) === n}">${label}</button>`).join("")}</span>`;

/* Nur freigegebene Gerichte kommen in die automatische Planung.
   Gilt für den ganzen Haushalt; ohne Angabe: Nein. */
const autoButtons = r => `<span class="rate" role="group" aria-label="In automatische Vorschläge aufnehmen">${
  [["1", "Ja"], ["", "Nein"]].map(([v, label]) => `<button type="button" data-auto="${esc(r.id)}" data-v="${v}" aria-pressed="${!!plan.auto[r.id] === !!v}">${label}</button>`).join("")}</span>`;

document.addEventListener("click", e => {
  const a = e.target.closest("[data-auto]");
  if (a) {
    const id = a.dataset.auto;
    if (a.dataset.v) plan.auto[id] = 1; else delete plan.auto[id];
    savePlan();
    document.querySelectorAll(`[data-auto="${CSS.escape(id)}"]`).forEach(x => x.setAttribute("aria-pressed", String(!!x.dataset.v === !!plan.auto[id])));
    return;
  }
  const b = e.target.closest("[data-rate]");
  if (!b || !signedIn()) return;
  const id = b.dataset.rate, key = `${id}|${me()}`, n = Number(b.dataset.n);
  if (plan.ratings[key] === n) delete plan.ratings[key]; else plan.ratings[key] = n;
  savePlan();
  document.querySelectorAll(`[data-rate="${CSS.escape(id)}"]`).forEach(x => x.setAttribute("aria-pressed", String(Number(x.dataset.n) === myRating(id))));
});

/* ---------- Menüs ("Menü: Grillabend" im Rezeptkopf der Datei) ----------
   Ein Menü ist nur ein Name, den mehrere Rezepte tragen. */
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
/* Eigene Menüs zuerst. Haben zwei Personen gleichzeitig denselben Namen
   vergeben, bekommt das zweite eine Nummer. */
function ownMenus() {
  const names = new Set(MENUS.map(m => m.name));
  return plan.menus.map(x => {
    let name = x.set;
    for (let i = 2; names.has(name); i++) name = `${x.set} (${i})`;
    names.add(name);
    const items = x.items.filter(recipeOf);
    return { id: x.id, name, items, recipes: items.map(recipeOf) };
  }).filter(m => m.recipes.length);
}
const allMenus = () => [...ownMenus(), ...MENUS];
const menuOf = name => name ? allMenus().find(m => m.name === name) : undefined;
/* Eigene Menüs merken sich die Portionen, die übrigen nehmen die des Rezepts. */
const menuItems = s => s.recipes.map((r, i) => recipeItem(r, s.items?.[i].n));
const STRIPES = {
  "Mezze-Abend": "--ember", "Grillabend": "--plum",
  "Italienischer Abend": "--basil", "Weihnachtsmenü": "--slate",
};

const dishCount = n => n === 1 ? "1 Gericht" : `${n} Gerichte`;
const mealName = m => m.set || titleOf(m.items[0]) +
  (m.items.length > 1 ? ` + ${m.items.length - 1} ${m.items.length === 2 ? "weiteres" : "weitere"}` : "");
const cookable = m => m.items.filter(recipeOf);

/* Alles neu zeichnen, was den Plan zeigt – auch das offene Rezept. */
function refreshPlan() {
  renderMenu();
  if (state.view === "list") render();
  if (state.open) { const top = $("#sheet").scrollTop; renderSheet(); $("#sheet").scrollTop = top; }
}
/* Änderung speichern und mit Rückgängig melden. Entfernt wird ohne Rückfrage,
   ein Fehltipper soll aber nichts kosten. */
function changePlan(change, message) {
  const before = localState();
  change();
  const after = localState();
  savePlan();
  refreshPlan();
  toast(message, "Rückgängig", () => {
    // Nur diese Änderung zurücknehmen, nicht, was inzwischen von anderen kam.
    plan = planFrom(mergeStates(after, before, localState()));
    savePlan();
    refreshPlan();
  });
}

/* ---------- Auswahl von unten ("Was möchtest du tun?") ---------- */
function ask(title, options) {
  const d = $("#planAsk");
  d.innerHTML = `<h2 id="planAskTitle">${esc(title)}</h2>${options.map(([label], i) =>
    `<button type="button" data-i="${i}">${esc(label)}</button>`).join("")}
    <button type="button" data-i="-1">Abbrechen</button>`;
  d.onclick = e => {
    const b = e.target.closest("button");
    if (!b && e.target !== d) return;   // Tipp daneben schließt, Tipp auf den Titel nicht
    d.close();
    options[b?.dataset.i]?.[1]();
  };
  d.showModal();
}

/* Wie ask, aber mit einem Namensfeld. check gibt einen Fehlertext zurück. */
function askName(title, value, check, save) {
  const d = $("#planAsk");
  d.innerHTML = `<form><h2 id="planAskTitle">${esc(title)}</h2>
    <label class="newrecipe__field"><span>Name</span><input name="name" autocomplete="off" maxlength="40" required value="${esc(value)}"></label>
    <p class="konto__status" role="status"></p><button class="konto__main">Speichern</button></form>
    <button type="button" data-cancel>Abbrechen</button>`;
  d.onclick = e => { if (e.target.closest("[data-cancel]")) d.close(); };
  d.querySelector("form").onsubmit = e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim().replace(/\s+/g, " ");
    const error = name ? check(name) : "Bitte einen Namen eintragen.";
    if (error) { d.querySelector(".konto__status").textContent = error; return; }
    d.close();
    save(name);
  };
  d.showModal();
}

/* ---------- Eigene Menüs ---------- */
const sameName = (a, b) => a.toLocaleLowerCase("de") === b.toLocaleLowerCase("de");
const nameTaken = except => name => allMenus().some(m => m.id !== (except || 0) && sameName(m.name, name))
  ? "Ein Menü mit diesem Namen gibt es schon." : "";
const dishKey = list => list.map(x => x.id).sort().join();
/* Anbieten, solange es kein Menü mit genau diesen Gerichten gibt. */
const canSaveMenu = m => cookable(m).length > 1 && !allMenus().some(s => dishKey(s.recipes) === dishKey(cookable(m)));
function saveAsMenu(m) {
  const items = cookable(m).map(i => recipeItem(recipeOf(i), portionsOf(i)));
  const create = () => askName("Als Menü speichern", "", nameTaken(), name => changePlan(() => {
    plan.menus.push({ id: newId(), set: name, step: 0, items });
    m.set = name;
  }, `Menü „${name}“ gespeichert`));
  const own = ownMenus().find(x => x.name === m.set);
  if (!own) { create(); return; }
  ask("Als Menü speichern", [
    [`„${own.name}“ aktualisieren`, () => changePlan(() => { plan.menus.find(x => x.id === own.id).items = items; }, `„${own.name}“ aktualisiert`)],
    ["Neues Menü anlegen", create],
  ]);
}
function manageMenus() {
  const list = ownMenus();
  if (list.length === 1) manageMenu(list[0]);
  else ask("Eigene Menüs", list.map(m => [m.name, () => manageMenu(m)]));
}
function manageMenu(m) {
  ask(m.name, [
    ["Umbenennen", () => askName("Menü umbenennen", m.name, nameTaken(m.id), name => changePlan(() => {
      plan.menus.find(x => x.id === m.id).set = name;
      plan.meals.concat(draft || []).forEach(x => { if (x.set === m.name) x.set = name; });
    }, `Menü heißt jetzt „${name}“`))],
    ["Löschen", () => changePlan(() => { plan.menus = plan.menus.filter(x => x.id !== m.id); }, `Menü „${m.name}“ gelöscht`)],
  ]);
}

/* ---------- Aus dem Rezept heraus planen ---------- */
const planLabel = r => onPlan(r.id) ? "Im Essensplan ✓" : "Einplanen";

/* Ist der Plan leer, wird sofort eingeplant. Sonst ist offen, ob das Gericht
   zu einer geplanten Mahlzeit gehört oder eine eigene wird. */
function planRecipe(r, servings) {
  const own = () => changePlan(() => plan.meals.push({ id: newId(), step: 0, items: [recipeItem(r, servings)] }),
    `${r.title} eingeplant`);
  if (!plan.meals.length) { own(); return; }
  const has = m => m.items.some(i => i.id === r.id);
  ask(r.title, [
    ["Als eigene Mahlzeit einplanen", own],
    ...plan.meals.filter(m => !has(m) && m.items.length < MAX_DISHES).map(m =>
      [`Zu „${mealName(m)}“ hinzufügen`, () => changePlan(() => {
        m.items.push(recipeItem(r, servings));
        m.step = 0;
      }, `Zu „${mealName(m)}“ hinzugefügt`)]),
    ...plan.meals.filter(has).map(m =>
      [m.items.length > 1 ? `Aus „${mealName(m)}“ entfernen` : "Eigene Mahlzeit entfernen", () => removeDish(m.id, r.id)]),
  ]);
}

function removeDish(mealId, dishId) {
  const m = plan.meals.find(x => x.id === mealId), it = m?.items.find(i => i.id === dishId);
  if (!it) return;
  changePlan(() => {
    m.items = m.items.filter(i => i !== it);
    tidySet(m);
    if (!m.items.length) plan.meals = plan.meals.filter(x => x !== m);
  }, `${titleOf(it)} entfernt`);
}
/* Den Menünamen trägt eine Mahlzeit, solange noch ein Gericht daraus dabei ist. */
function tidySet(m) {
  if (m.set && !menuOf(m.set)?.recipes.some(r => m.items.some(i => i.id === r.id))) delete m.set;
}

const setMeal = name => plan.meals.find(m => m.set === name);
const setPlanned = s => s.recipes.filter(r => setMeal(s.name)?.items.some(i => i.id === r.id)).length;

/* Ganzes Menü einplanen, den Rest ergänzen oder – ist alles geplant – wieder
   herausnehmen. Betrifft nur die Mahlzeit dieses Menüs. */
function toggleWholeMenu(name) {
  const s = menuOf(name);
  if (!s) return;
  const m = setMeal(name), n = setPlanned(s), ids = new Set(s.recipes.map(r => r.id));
  if (m && n === s.recipes.length) {
    changePlan(() => {
      m.items = m.items.filter(i => !ids.has(i.id));
      tidySet(m);
      if (!m.items.length) plan.meals = plan.meals.filter(x => x !== m);
    }, `${name} aus dem Plan entfernt`);
    return;
  }
  const rest = menuItems(s).filter(x => !m?.items.some(i => i.id === x.id));
  if ((m?.items.length || 0) + rest.length > MAX_DISHES) { toast(`Höchstens ${MAX_DISHES} Gerichte je Mahlzeit`); return; }
  changePlan(() => {
    if (m) { m.items.push(...rest); m.step = 0; }
    else plan.meals.push({ id: newId(), set: name, step: 0, items: rest });
  }, `${name}: ${dishCount(rest.length)} eingeplant`);
}

/* ---------- Bring! ----------
   Die Liste stellt /einkauf/… zusammen (Netlify-Funktion), Bring! holt sie
   dort ab wie ein einzelnes Rezept. Freie Texte haben keine Zutaten. */
const PANTRY = window.PANTRY || [];     // [Gruppe, [Zutaten]], entsteht in build.py
const homeList = () => PANTRY.flatMap(([, list]) => list).filter(x => plan.home[x]);
/* Gleiche Schreibweise wie homeKey() in einkauf.mjs. */
const homeKey = label => label.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z]/g, "");
function shopLink(meals) {
  const list = meals.flatMap(cookable).map(i => `${i.id}_${portionsOf(i)}`), home = homeList();
  if (home.length) list.push("ohne_" + home.map(homeKey).join("_"));
  const page = new URL("einkauf/" + list.join("~"),
    location.href.split(/[?#]/)[0]).href;
  return "https://api.getbring.com/rest/bringrecipes/deeplink?" + new URLSearchParams({
    url: page, source: "web", baseQuantity: "1", requestedQuantity: "1",
  });
}

/* ---------- Bild einer Mahlzeit: die Gerichte in Reihen ---------- */
const ROWS = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [4, 5] };
function mealPicture(m, w, h) {
  const list = m.items.slice(0, MAX_DISHES), rows = ROWS[list.length] || [];
  const p = Math.floor(Math.min(w / Math.max(...rows, 1), h / (1 + .8 * (rows.length - 1))));
  let i = 0;
  return `<span class="p-cloth" aria-hidden="true" style="--stripe:var(${STRIPES[m.set] || "--saffron"})">${
    rows.map(n => `<span class="p-row" style="--p:${p}px">${list.slice(i, i += n).map(it => {
      const img = recipeOf(it)?.image;
      return `<span class="p-plate">${img ? `<img src="${esc(img)}" alt="" decoding="async">` : `<span class="p-own"></span>`}</span>`;
    }).join("")}</span>`).join("")}</span>`;
}

/* ---------- Plan ---------- */
/* Direkt nach "Als gekocht markieren": Rückgängig und der Weg zum Vorschlag,
   solange man noch weiß, was nicht gepasst hat. Nur Fehler und Verbesserungen –
   kein "gerne wieder", das wäre nur Rauschen in den Vorschlägen. */
let justCooked = null;   // { meal, before } – Mahlzeit und vorherige Zeitpunkte
let allPast = false;

function cookedBox() {
  if (!justCooked) return "";
  return `<div class="cooked" role="status">
    <p><strong>${esc(mealName(justCooked.meal))}</strong> ist gekocht. ${signedIn() ? "Wie war es?" : "Stimmte etwas nicht oder geht etwas besser?"}</p>
    ${!signedIn() ? "" : `<ul class="cooked__rate">${cookable(justCooked.meal).map(i => `<li><span>${esc(titleOf(i))}</span>${rateButtons(i.id, titleOf(i))}</li>`).join("")}</ul>`}
    <div class="cooked__btns">
      <button type="button" class="ghost-btn" data-improve>Verbesserung melden</button>
      <button type="button" class="ghost-btn" data-uncook>Rückgängig</button>
      <button type="button" class="cooked__x" data-cookedok aria-label="Hinweis schließen">${ICON_CLOSE}</button>
    </div>
  </div>`;
}

function markCooked(m) {
  const list = cookable(m), now = Date.now();
  const done = () => {
    plan.meals = plan.meals.filter(x => x !== m);
    plan.past.unshift({ ...m, step: 0, at: now });
  };
  if (!list.length) { changePlan(done, `${mealName(m)} ist erledigt`); return; }
  justCooked = { meal: m, before: list.map(i => [i.id, lastCooked(i.id)]) };
  list.forEach(i => setLastCooked(i.id, now));
  done();
  savePlan();
  refreshPlan();
  window.scrollTo(0, 0);
}
function unmarkCooked() {
  const { meal, before } = justCooked;
  justCooked = null;
  before.forEach(([id, at]) => setLastCooked(id, at));
  plan.past = plan.past.filter(x => x.id !== meal.id);
  plan.meals.unshift(meal);
  savePlan();
  refreshPlan();
}

function openFeedback(id) {
  justCooked = null;
  openRecipe(id);
  const sheet = $("#sheet");
  sheet.querySelector('[data-act="feedback-open"]')?.click();
  sheet.querySelector("#feedback")?.scrollIntoView({ block: "start" });
}

/* "Vorlauf:" aus der Rezeptdatei – was lange vor dem Kochen beginnen muss.
   Bei mehreren Gerichten steht dabei, welches gemeint ist. */
const LEAD_ICON = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.6"/></svg>`;
function leadLines(m) {
  if (m.step === 2) return "";   // schon beim Kochen
  return m.items.filter(i => recipeOf(i)?.lead).map(i =>
    `<span class="p-lead">${LEAD_ICON}<span>${m.items.length > 1 ? `${esc(titleOf(i))}: ` : ""}${esc(recipeOf(i).lead)}</span></span>`).join("");
}

const portionStepper = (key, n, label) => `<span class="p-num" role="group" aria-label="Portionen ${esc(label)}">
  <button type="button" data-less="${esc(key)}" aria-label="${esc(label)}: weniger Portionen"${n === 1 ? " disabled" : ""}>−</button>
  <output${n ? "" : ` class="p-mix" aria-label="unterschiedlich"`}>${n || "–"}</output>
  <button type="button" data-more="${esc(key)}" aria-label="${esc(label)}: mehr Portionen"${n === MAX_PORTIONS ? " disabled" : ""}>+</button></span>`;
const sameNumber = list => new Set(list).size === 1 ? list[0] : 0;
/* Neue Zahlen für "Portionen für alle". Sind sie verschieden, vereinheitlicht
   der erste Tipp auf die häufigste – sonst gingen eigene Zahlen still verloren. */
function stepAll(list, step) {
  if (sameNumber(list)) return clampPortions(list[0] + step);
  const count = n => list.filter(x => x === n).length;
  return [...list].sort((a, b) => count(b) - count(a))[0];
}

function pastSection() {
  if (!plan.past.length) return "";
  const list = allPast ? plan.past : plan.past.slice(0, 5);
  return `<section class="p-later"><h2>Zuletzt gekocht</h2><ul class="p-list">${list.map(m => `
      <li><button type="button" class="p-name" data-past="${m.id}">${esc(mealName(m))}${m.at ? `<small>${fmtAgo(m.at)}</small>` : ""}</button>
        <button type="button" class="p-link" data-again="${m.id}">Erneut planen</button></li>`).join("")}</ul>
    ${plan.past.length > list.length ? `<button type="button" class="p-link" data-allpast>Alle ${plan.past.length} anzeigen</button>` : ""}
  </section>`;
}

function renderPlan() {
  const host = $("#planBody"), dock = $("#planDock");
  const [m, ...rest] = plan.meals;
  const planBtn = `<button type="button" class="ghost-btn" data-new>+ Planen</button>`;
  if (!m) {
    host.innerHTML = `${cookedBox()}<h1 class="p-title">Noch nichts geplant</h1>
      <p class="p-state">Wähle einzelne Gerichte oder ein ganzes Menü.${SERVER.url ? "" : " Der Plan bleibt auf diesem Gerät."}</p>${pastSection()}`;
    dock.innerHTML = `<div><button type="button" class="p-main" data-new>Gericht oder Menü planen</button>${
      signedIn() ? `<button type="button" class="p-second" data-suggest>Plan vorschlagen lassen</button>` : ""}</div>`;
    return;
  }
  const cook = cookable(m), same = sameNumber(cook.map(portionsOf));
  const step = m.step || 0;
  /* Breite des Bilds aus dem Platz berechnen; ab 1180 px stehen zwei Spalten. */
  const box = host.clientWidth;
  const w = Math.min(480, window.innerWidth >= 1180 ? (box - 56) * .56 : box) - 48;
  const open = rest.concat(m).filter(x => !x.step && cookable(x).length);
  host.innerHTML = `${cookedBox()}<div class="p-cols"><section>
      <div class="p-head"><p>Als Nächstes</p>${planBtn}</div>
      <h1 class="p-title">${esc(mealName(m))}</h1>
      <p class="p-state">${["Geplant", "Zutaten an Bring! gesendet", "Kochen gestartet"][step]}</p>
      ${leadLines(m)}
      ${mealPicture(m, w, m.items.length > 3 ? 210 : 170)}
      <ul class="p-list">
        ${cook.length > 1 ? `<li><span class="p-all">Portionen für alle</span>${portionStepper("*", same, "Alle Gerichte")}</li>` : ""}
        ${m.items.map(i => `<li><button type="button" class="p-name" data-dish="${esc(i.id)}">${esc(titleOf(i))}</button>${
          recipeOf(i) ? portionStepper(i.id, portionsOf(i), titleOf(i)) : ""}</li>`).join("")}
      </ul>
      <div class="p-links"><button type="button" class="p-link" data-edit>Gerichte ändern</button>${
        canSaveMenu(m) ? `<button type="button" class="p-link" data-savemenu>Als Menü speichern</button>` : ""}</div>
    </section>
    <div>
      ${rest.length ? `<section class="p-later"><h2>Danach</h2>${rest.map(x => `
        <button type="button" class="p-mini" data-meal="${x.id}">${mealPicture(x, 86, 74)}
          <span><b>${esc(mealName(x))}</b><small>${cookable(x).length ? dishCount(x.items.length) : "Ohne Rezept"}${
            ["", ", an Bring! gesendet", ", Kochen gestartet"][x.step || 0]}</small>${leadLines(x)}</span></button>`).join("")}
        ${open.length > 1 ? `<a class="p-link" data-shopall href="${esc(shopLink(open))}" target="_blank" rel="noopener">Zutaten für ${open.length} Mahlzeiten an Bring! senden</a>` : ""}
      </section>` : ""}
      ${pastSection()}
    </div></div>`;

  const shop = (cls, label) => `<a class="${cls}" data-shop href="${esc(shopLink([m]))}" target="_blank" rel="noopener">${label}</a>`;
  const btn = (cls, act, label) => `<button type="button" class="${cls}" ${act}>${label}</button>`;
  dock.innerHTML = `<div>${!cook.length ? btn("p-main", "data-done", "Als erledigt markieren")
    : step === 0 ? shop("p-main", "Zutaten an Bring! senden") + btn("p-second", "data-cook", "Direkt kochen")
    : step === 1 ? btn("p-main", "data-cook", "Kochen starten") + shop("p-second", "Nochmal an Bring! senden")
    : btn("p-main", "data-done", "Als gekocht markieren") + btn("p-second", "data-cook", "Kochansicht öffnen")}</div>`;
}

/* Ein Rezept öffnet sich im Kochmodus, mehrere als ein gemeinsamer Ablauf. */
function cookMeal(m) {
  const list = cookable(m);
  if (!list.length) return;
  m.step = 2;
  savePlan();
  if (list.length > 1) { openMealCook(m.id); return; }
  openRecipe(list[0].id, portionsOf(list[0]));
  if (!state.cook) { state.cook = true; requestWakeLock(); renderSheet(); }
}

function planClick(e) {
  const b = e.target.closest("button, a");
  if (!b) return;
  const d = b.dataset, m = plan.meals[0];
  const later = () => setTimeout(refreshPlan, 0);   // der Link braucht sein Element noch
  if ("new" in d) openPick();
  else if ("suggest" in d) openSuggest();
  else if ("edit" in d) openPick(m);
  else if ("savemenu" in d) saveAsMenu(m);
  else if ("shop" in d) { if (!m.step) { m.step = 1; savePlan(); } later(); }
  else if ("shopall" in d) {
    plan.meals.forEach(x => { if (!x.step && cookable(x).length) x.step = 1; });
    savePlan();
    later();
  }
  else if ("cook" in d) cookMeal(m);
  else if ("done" in d) markCooked(m);
  else if ("uncook" in d) unmarkCooked();
  else if ("cookedok" in d) { justCooked = null; renderMenu(); }
  else if ("improve" in d) {
    const list = cookable(justCooked.meal);
    if (list.length === 1) openFeedback(list[0].id);
    else ask("Zu welchem Gericht?", list.map(i => [titleOf(i), () => openFeedback(i.id)]));
  }
  else if (d.less || d.more) {
    const key = d.less || d.more, step = d.more ? 1 : -1;
    if (key === "*") {
      const list = cookable(m), mixed = !sameNumber(list.map(portionsOf)), n = stepAll(list.map(portionsOf), step);
      const set = () => list.forEach(i => { i.n = n; });
      if (mixed) changePlan(set, `Alle Gerichte auf ${n} ${n === 1 ? "Portion" : "Portionen"} gesetzt`);
      else { set(); savePlan(); renderMenu(); }
    } else {
      const it = m.items.find(i => i.id === key);
      it.n = clampPortions(portionsOf(it) + step);
      savePlan();
      renderMenu();
    }
    // Neu gezeichnet – der Fokus bleibt trotzdem auf dem Knopf.
    $(`#planBody [data-${d.more ? "more" : "less"}="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  else if (d.dish) {
    const it = m.items.find(i => i.id === d.dish);
    ask(titleOf(it), [
      ...(recipeOf(it) ? [["Rezept öffnen", () => openRecipe(it.id, portionsOf(it))]] : []),
      ["Aus dem Plan entfernen", () => removeDish(m.id, it.id)],
    ]);
  }
  else if (d.meal) {
    const x = plan.meals.find(o => o.id === d.meal);
    ask(mealName(x), [
      ["Als Nächstes kochen", () => {
        changePlan(() => { plan.meals = [x, ...plan.meals.filter(o => o !== x)]; }, `${mealName(x)} ist als Nächstes dran`);
        window.scrollTo(0, 0);
      }],
      ["Gerichte ändern", () => openPick(x)],
      ...(canSaveMenu(x) ? [["Als Menü speichern", () => saveAsMenu(x)]] : []),
      ["Aus dem Plan entfernen", () => changePlan(() => { plan.meals = plan.meals.filter(o => o !== x); }, `${mealName(x)} entfernt`)],
    ]);
  }
  else if (d.again) planAgain(d.again);
  else if (d.past) {
    const x = plan.past.find(o => o.id === d.past);
    ask(mealName(x), [
      ...cookable(x).map(i => [`Rezept öffnen${x.items.length > 1 ? `: ${titleOf(i)}` : ""}`, () => openRecipe(i.id, portionsOf(i))]),
      ["Erneut planen", () => planAgain(x.id)],
      ...(canSaveMenu(x) ? [["Als Menü speichern", () => saveAsMenu(x)]] : []),
      ["Aus der Liste entfernen", () => changePlan(() => { plan.past = plan.past.filter(o => o !== x); }, `${mealName(x)} entfernt`)],
    ]);
  }
  else if ("konto" in d) openKonto();
  else if ("allpast" in d) { allPast = true; renderMenu(); }
}
function planAgain(id) {
  const x = plan.past.find(o => o.id === id);
  if (!x) return;
  const { at, ...copy } = JSON.parse(JSON.stringify(x));
  changePlan(() => plan.meals.push({ ...copy, id: newId(), step: 0 }), `${mealName(x)} eingeplant`);
}

/* ---------- Gerichte auswählen ----------
   Eine Auswahl für neue Mahlzeiten und zum Ändern: Suche, ganze Menüs und
   einzelne Gerichte. Eigene Adresse, damit die Zurück-Geste zum Plan führt. */
const PICK_HASH = "#/plan/auswahl";
const FRESH_TAB = "Passt dazu";
const PICK_TABS = [
  ["Hauptspeisen", ["Hauptspeise"]], ["Vorspeisen", ["Vorspeise", "Snack"]],
  ["Beilagen", ["Beilage", "Zutat"]], ["Backen", ["Backen"]], ["Desserts", ["Dessert"]],
];
const tabOf = r => (PICK_TABS.find(t => t[1].includes(r.category)) || PICK_TABS[0])[0];
let draft = null, pickTab = PICK_TABS[0][0], pickQuery = "";

const inDraft = id => draft.items.some(i => i.id === id);

function openPick(m) {
  draft = m ? JSON.parse(JSON.stringify(m)) : { items: [] };
  draft.was = JSON.stringify(draft.items);
  pickQuery = "";
  pickTab = PICK_TABS[0][0];
  $("#toast").hidden = true;
  if (location.hash !== PICK_HASH) history.pushState({ pick: true }, "", PICK_HASH);
  renderMenu();
  window.scrollTo(0, 0);
}
/* Verlassen geht immer über den Verlauf; aufgeräumt wird in leavePick. */
function leavePick() {
  const x = draft;
  draft = null;
  if (x && JSON.stringify(x.items) !== x.was) {
    toast("Auswahl verworfen", "Rückgängig", () => {
      setView("plan");
      openPick();
      draft = x;
      renderMenu();
    });
  }
}
function savePick() {
  const { was, ...x } = draft;
  const changed = JSON.stringify(x.items) !== was;
  draft = null;
  history.back();
  if (!changed) return;
  if (x.id) changePlan(() => {
    // Neue Gerichte sind noch nicht eingekauft, der nächste Schritt beginnt von vorn.
    const old = new Set(plan.meals.find(o => o.id === x.id)?.items.map(i => i.id));
    if (x.items.some(i => recipeOf(i) && !old.has(i.id))) x.step = 0;
    if (plan.meals.some(o => o.id === x.id)) plan.meals = plan.meals.map(o => o.id === x.id ? x : o);
    else plan.meals.push(x);   // inzwischen per Rückgängig entfernt
  }, "Änderungen übernommen");
  else changePlan(() => plan.meals.push({ ...x, id: newId(), step: 0 }), `${mealName(x)} eingeplant`);
}

function addToDraft(items) {
  const list = items.filter(i => !inDraft(i.id));
  if (draft.items.length + list.length > MAX_DISHES) { toast(`Höchstens ${MAX_DISHES} Gerichte je Mahlzeit`); return false; }
  draft.items.push(...list);
  return true;
}
const setPicked = s => s.recipes.every(r => inDraft(r.id));
function toggleSet(name) {
  const s = menuOf(name);
  if (setPicked(s)) {
    // Was auch zu einem anderen ausgewählten Menü gehört, bleibt.
    const keep = new Set(allMenus().filter(o => o.name !== name && setPicked(o)).flatMap(o => o.recipes.map(r => r.id)));
    draft.items = draft.items.filter(i => keep.has(i.id) || !s.recipes.some(r => r.id === i.id));
    if (draft.set === name) delete draft.set;
    return;
  }
  const empty = !draft.items.length;
  if (addToDraft(menuItems(s)) && empty) draft.set = name;
}

/* "Passt dazu": Rezepte, die dieselben schnell verderblichen Zutaten nutzen wie
   die Auswahl und der übrige Plan. Die Liste dazu entsteht in build.py. */
function freshWanted() {
  const all = new Set();
  plan.meals.filter(m => m.id !== draft.id).flatMap(m => m.items).concat(draft.items)
    .forEach(i => (recipeOf(i)?.fresh || []).forEach(f => all.add(f)));
  return all;
}
function freshHits() {
  const wanted = freshWanted();
  return RECIPES.filter(r => !inDraft(r.id) && !onPlan(r.id))
    .map(r => ({ r, shared: (r.fresh || []).filter(f => wanted.has(f)) }))
    .filter(x => x.shared.length)
    .sort((a, b) => b.shared.length - a.shared.length || a.r.time - b.r.time || a.r.title.localeCompare(b.r.title, "de"))
    .slice(0, 12);
}

function pickHits(q) {
  const list = words(q);
  if (!list.length) return [];
  const byTitle = [], byIngredient = [];
  RECIPES.forEach(r => {
    if (list.every(w => r.find.title.includes(w))) byTitle.push(r);
    else if (list.every(w => r.find.title.includes(w) || r.find.ingredientWords.some(x => x.startsWith(w)))) byIngredient.push(r);
  });
  return byTitle.concat(byIngredient);
}

const dishRow = (r, note) => `<button type="button" class="p-dish" data-pick="${esc(r.id)}" aria-pressed="${inDraft(r.id)}">
  ${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" decoding="async">` : `<span class="p-own"></span>`}
  <span><b>${esc(r.title)}</b><small>${note ? esc(note) : [r.time && `${r.time} Min.`, ratingText(r.id), r.lead].filter(Boolean).map(esc).join(" · ")}</small></span></button>`;

function renderPick() {
  $("#planBody").innerHTML = `<div class="p-head p-head--pick"><h1 class="p-title">${draft.id ? "Gerichte ändern" : "Gerichte auswählen"}</h1>
      <button type="button" class="ghost-btn" data-cancel>Abbrechen</button></div>
    <input class="p-find" id="pickSearch" type="search" enterkeyhint="search" autocomplete="off" maxlength="80"
      placeholder="Gericht suchen oder eintragen" aria-label="Gericht suchen oder eintragen" value="${esc(pickQuery)}">
    ${signedIn() && !draft.id ? `<button type="button" class="p-link" data-suggest>Plan vorschlagen lassen</button>` : ""}
    <div id="pickHits"></div>`;
  /* Beim Tippen nur die Treffer neu zeichnen, damit die Handytastatur offen bleibt. */
  $("#pickSearch").oninput = e => { pickQuery = e.target.value; renderPickHits(); };
  $("#pickSearch").onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
  renderPickHits();
  renderPickDock();
}
function renderPickHits() {
  const q = pickQuery.trim();
  if (q) {
    $("#pickHits").innerHTML = `<button type="button" class="p-free" data-free>„${esc(q)}“ ohne Rezept eintragen</button>
      <div class="p-dishes">${pickHits(q).map(r => dishRow(r)).join("")}</div>`;
    return;
  }
  $("#pickHits").innerHTML = `${`<h2 class="p-sub">Menüs</h2><div class="p-sets">${allMenus().map(s => `
      <button type="button" class="p-set" data-set="${esc(s.name)}" aria-pressed="${setPicked(s)}">
        ${mealPicture({ set: s.name, items: s.recipes.map(r => recipeItem(r)) }, 138, 118)}
        <b>${esc(s.name)}</b><small>${setPicked(s) ? "ausgewählt" : dishCount(s.recipes.length)}</small></button>`).join("")}</div>`}${
      ownMenus().length ? `<button type="button" class="p-link" data-manage>Eigene Menüs verwalten</button>` : ""}
    <h2 class="p-sub">Einzelne Gerichte</h2><div class="p-tabs" id="pickTabs"></div><div id="pickList"></div>`;
  renderPickTabs();
  renderPickList();
}
function renderPickTabs() {
  const host = $("#pickTabs");
  if (!host) return;
  const names = PICK_TABS.map(t => t[0]);
  if (pickTab === FRESH_TAB || freshHits().length) names.push(FRESH_TAB);
  const x = host.scrollLeft;
  host.innerHTML = names.map(n => `<button type="button" data-tab="${n}" aria-pressed="${n === pickTab}">${n}</button>`).join("");
  host.scrollLeft = x;
}
function renderPickList() {
  if (pickTab === FRESH_TAB) {
    const hits = freshHits();
    $("#pickList").innerHTML = `<p class="p-state">${hits.length
      ? "Diese Gerichte verbrauchen dieselben frischen Zutaten wie dein Plan."
      : "Dazu passt gerade kein weiteres Gericht."}</p>
      <div class="p-dishes">${hits.map(h => dishRow(h.r, "nutzt auch " + h.shared.join(", "))).join("")}</div>`;
    return;
  }
  $("#pickList").innerHTML = `<div class="p-dishes">${RECIPES.filter(r => tabOf(r) === pickTab)
    .sort((a, b) => a.title.localeCompare(b.title, "de")).map(r => dishRow(r)).join("")}</div>`;
}
function renderPickDock() {
  const n = draft.items.length, dock = $("#planDock"), x = dock.querySelector(".p-sel")?.scrollLeft || 0;
  dock.innerHTML = `<div>${n ? `<div class="p-sel">${draft.items.map(i => `
      <button type="button" data-drop="${esc(i.id)}" aria-label="${esc(titleOf(i))} entfernen">${
        recipeOf(i)?.image ? `<img src="${esc(recipeOf(i).image)}" alt="" decoding="async">` : `<i>${esc(titleOf(i))}</i>`}</button>`).join("")}</div>` : ""}
    <button type="button" class="p-main" data-save${n ? "" : " disabled"}>${
      !n ? "Noch nichts ausgewählt" : draft.id ? "Änderungen übernehmen" : `${dishCount(n)} einplanen`}</button></div>`;
  const sel = dock.querySelector(".p-sel");
  if (sel) sel.scrollLeft = x;
  measureDock();
}
/* Nur die Markierungen ändern: Bilder flackern nicht, Position und Fokus bleiben. */
function syncPick() {
  tidySet(draft);
  document.querySelectorAll("#pickHits [data-pick]").forEach(b => b.setAttribute("aria-pressed", String(inDraft(b.dataset.pick))));
  document.querySelectorAll("#pickHits [data-set]").forEach(b => {
    const s = menuOf(b.dataset.set), on = setPicked(s);
    b.setAttribute("aria-pressed", String(on));
    b.querySelector("small").textContent = on ? "ausgewählt" : dishCount(s.recipes.length);
  });
  renderPickTabs();
  renderPickDock();
}

function pickClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if ("cancel" in d) history.back();
  else if ("save" in d) savePick();
  else if ("manage" in d) manageMenus();
  else if ("suggest" in d) { leavePick(); openSuggest(true); }
  else if (d.set) { toggleSet(d.set); syncPick(); }
  else if (d.pick) {
    if (inDraft(d.pick)) draft.items = draft.items.filter(i => i.id !== d.pick);
    else addToDraft([recipeItem(BY_ID.get(d.pick))]);
    syncPick();
  }
  else if (d.drop) { draft.items = draft.items.filter(i => i.id !== d.drop); syncPick(); }
  else if ("free" in d) {
    if (!addToDraft([freeItem(pickQuery.trim())])) return;
    pickQuery = "";
    renderPick();
  }
  else if (d.tab) {
    pickTab = d.tab;
    renderPickTabs();
    renderPickList();
    $(`#pickTabs [data-tab="${pickTab}"]`)?.focus({ preventScroll: true });
    // Wer weiter unten umschaltet, beginnt die neue Liste oben.
    const bar = $(".topbar").offsetHeight + $("#pickTabs").offsetHeight;
    const top = $("#pickList").getBoundingClientRect().top;
    if (top < bar) window.scrollBy(0, top - bar);
  }
}

/* ---------- Automatische Planung ----------
   Nur mit Anmeldung und nur aus freigegebenen Gerichten (plan.auto). Jedes
   Gericht wird eine eigene Mahlzeit. Zwei Seiten mit eigener Adresse: die
   Vorschläge und die Liste der Freigaben. */
const SUGGEST_HASH = "#/plan/vorschlag", RELEASE_HASH = "#/plan/freigabe", HOME_HASH = "#/plan/vorrat";
const planPage = () => ({ [SUGGEST_HASH]: "suggest", [RELEASE_HASH]: "release", [HOME_HASH]: "home" })[location.hash] || "";
const SUGGEST_KEY = "vorschlag.v1";
const SUGGEST_MAX = { meals: 10, people: MAX_PORTIONS };
let suggest = null, releaseTab = PICK_TABS[0][0];

function goPage(hash, replace) {
  history[replace ? "replaceState" : "pushState"]({ page: true }, "", hash);
  renderMenu();
  window.scrollTo(0, 0);
}
function leavePage(target) {
  if (history.state?.page) { history.back(); return; }
  history.replaceState({}, "", target);   // direkt über die Adresse geöffnet
  renderMenu();
}
function openSuggest(replace) {
  suggest = null;
  goPage(SUGGEST_HASH, replace);
}

const released = () => RECIPES.filter(r => plan.auto[r.id]);
/* Ohne Angabe je Portion grob aus dem Wert je 100 g geschätzt. */
const kcalGuess = r => r.portion?.kcal || (r.kcal ? r.kcal * 4.5 : 600);
const KIND = new Set(["Pasta", "Asiatisch", "Orientalisch", "Italienisch", "Bowl & Salat", "Burger", "Grillen", "Brot & Teig"]);

/* Je höher, desto eher vorgeschlagen: gute Bewertung, lange nicht gekocht,
   auf Wunsch weniger Kalorien, andere Art als die übrigen Vorschläge, gleiche
   frische Zutaten. Der Zufall sorgt für Abwechslung. */
function suggestScore(r, chosen) {
  const rated = allRatings(r.id), at = lastCooked(r.id), days = at ? daysAgo(at) : 0;
  let s = rated.length ? rated.reduce((a, b) => a + b) / rated.length : 2;
  s += !at ? .5 : days < 14 ? -4 : Math.min(1.5, days / 60);
  if (suggest.light) s += Math.max(-3, Math.min(.5, (700 - kcalGuess(r)) / 100));
  chosen.forEach(o => { s -= .8 * (r.tags || []).filter(t => KIND.has(t) && (o.tags || []).includes(t)).length; });
  const fresh = new Set(plan.meals.flatMap(m => m.items).map(recipeOf).concat(chosen).flatMap(o => o?.fresh || []));
  s += Math.min(1, .5 * (r.fresh || []).filter(f => fresh.has(f)).length);
  return s + Math.random();
}
function suggestNext(skip) {
  const chosen = suggest.list.map(id => BY_ID.get(id));
  let best = null, top = -Infinity;
  released().forEach(r => {
    if (onPlan(r.id) || suggest.list.includes(r.id) || skip.has(r.id)) return;
    const s = suggestScore(r, chosen);
    if (s > top) { top = s; best = r.id; }
  });
  return best;
}
function fillSuggest(skip = new Set()) {
  suggest.list = suggest.list.filter(id => plan.auto[id] && !onPlan(id)).slice(0, suggest.meals);
  while (suggest.list.length < suggest.meals) {
    const id = suggestNext(skip) || suggestNext(new Set());
    if (!id) break;
    suggest.list.push(id);
  }
}
function swapSuggest(i) {
  const old = suggest.list[i];
  suggest.seen.add(old);
  let id = suggestNext(suggest.seen);
  if (!id) { suggest.seen = new Set([old]); id = suggestNext(suggest.seen); }   // alle einmal gezeigt
  if (!id) { toast("Kein weiteres freigegebenes Gericht vorhanden"); return; }
  suggest.list[i] = id;
}

function renderSuggest() {
  if (!suggest) {
    const o = store.get(SUGGEST_KEY, null) || {};
    const num = (v, max, d) => Number.isInteger(v) && v >= 1 && v <= max ? v : d;
    suggest = { meals: num(o.meals, SUGGEST_MAX.meals, 3), people: num(o.people, SUGGEST_MAX.people, 2), light: !!o.light, list: [], seen: new Set() };
  }
  fillSuggest();
  const { meals, people, light, list } = suggest, n = released().length;
  const row = (key, label, v) => `<li><span class="p-all">${label}</span><span class="p-num" role="group" aria-label="${label}">
    <button type="button" data-opt="${key}" data-d="-1" aria-label="${label}: weniger"${v === 1 ? " disabled" : ""}>−</button><output>${v}</output>
    <button type="button" data-opt="${key}" data-d="1" aria-label="${label}: mehr"${v === SUGGEST_MAX[key] ? " disabled" : ""}>+</button></span></li>`;
  const note = r => [r.time && `${r.time} Min.`, light && r.portion?.kcal && `ca. ${r.portion.kcal} kcal je Portion`, ratingText(r.id),
    lastCooked(r.id) && `zuletzt ${fmtAgo(lastCooked(r.id))}`, r.lead].filter(Boolean).join(" · ");
  $("#planBody").innerHTML = `<div class="p-head p-head--pick"><h1 class="p-title">Plan vorschlagen</h1>
      <button type="button" class="ghost-btn" data-leave>Abbrechen</button></div>
    <ul class="p-list p-opts">${row("meals", "Mahlzeiten", meals)}${row("people", "Personen", people)}
      <li><span class="p-all">Kalorien</span><span class="rate" role="group" aria-label="Kalorien">
        <button type="button" data-light="" aria-pressed="${!light}">Egal</button>
        <button type="button" data-light="1" aria-pressed="${light}">Eher leicht</button></span></li></ul>
    <p class="p-state p-rel">${n === 1 ? "1 Gericht" : `${n} Gerichte`} freigegeben <button type="button" class="p-link" data-release>Freigaben ändern</button></p>
    ${list.length ? `<h2 class="p-sub">Vorschläge</h2><ul class="p-list">${list.map((id, i) => {
      const r = BY_ID.get(id);
      return `<li class="p-sug">${r.image ? `<img src="${esc(r.image)}" alt="" decoding="async">` : `<span class="p-own"></span>`}
        <span class="p-sug__t">${esc(r.title)}<small>${esc(note(r))}</small></span>
        <button type="button" class="p-link" data-swap="${i}" aria-label="${esc(r.title)} tauschen">Tauschen</button></li>`;
    }).join("")}</ul>` : ""}
    ${list.length < meals ? `<p class="p-state">${!n ? "Gib zuerst Gerichte frei, die vorgeschlagen werden dürfen."
      : !list.length ? "Alle freigegebenen Gerichte sind schon im Plan. Gib weitere frei."
      : "Mehr freigegebene Gerichte gibt es gerade nicht. Gib weitere frei."}</p>` : ""}`;
  $("#planDock").innerHTML = `<div>${list.length
    ? `<button type="button" class="p-main" data-take>${list.length === 1 ? "1 Mahlzeit" : `${list.length} Mahlzeiten`} einplanen</button>
       <button type="button" class="p-second" data-again>Neue Vorschläge</button>`
    : `<button type="button" class="p-main" data-release>Gerichte freigeben</button>`}</div>`;
  measureDock();
}

const releaseList = () => RECIPES.filter(r => tabOf(r) === releaseTab).sort((a, b) => a.title.localeCompare(b.title, "de"));
function renderRelease() {
  const list = releaseList(), x = $("#planBody .p-tabs")?.scrollLeft || 0;
  $("#planBody").innerHTML = `<h1 class="p-title p-title--page">Gerichte freigeben</h1>
    <p class="p-state">Nur ausgewählte Gerichte werden automatisch vorgeschlagen. Das gilt für alle in eurem Haushalt.</p>
    <div class="p-tabs">${PICK_TABS.map(([t]) => `<button type="button" data-tab="${t}" aria-pressed="${t === releaseTab}">${t}</button>`).join("")}</div>
    <button type="button" class="p-link" data-all></button>
    <div class="p-dishes">${list.map(r => `<button type="button" class="p-dish" data-free-id="${esc(r.id)}" aria-pressed="${!!plan.auto[r.id]}">
      ${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" decoding="async">` : `<span class="p-own"></span>`}
      <span><b>${esc(r.title)}</b><small>${[r.time && `${r.time} Min.`, ratingText(r.id)].filter(Boolean).join(" · ")}</small></span></button>`).join("")}</div>`;
  $("#planBody .p-tabs").scrollLeft = x;
  syncRelease();
}
function syncRelease() {
  const n = released().length;
  document.querySelectorAll("#planBody [data-free-id]").forEach(b => b.setAttribute("aria-pressed", String(!!plan.auto[b.dataset.freeId])));
  $("#planBody [data-all]").textContent = releaseList().every(r => plan.auto[r.id]) ? `Alle ${releaseTab} abwählen` : `Alle ${releaseTab} auswählen`;
  $("#planDock").innerHTML = `<div><button type="button" class="p-main" data-leave>Fertig (${n === 1 ? "1 Gericht" : `${n} Gerichte`} freigegeben)</button></div>`;
  measureDock();
}

/* Vorhandene Zutaten: was nicht auf die Einkaufsliste soll. Der Weg dorthin
   führt über das Konto, auch ohne Anmeldung. */
function renderHome() {
  $("#planBody").innerHTML = `<h1 class="p-title p-title--page">Vorhandene Zutaten</h1>
    <p class="p-state">Was du hier auswählst, wird nicht an Bring! gesendet.${signedIn() ? " Das gilt für alle in eurem Haushalt." : ""}</p>
    ${PANTRY.map(([group, list]) => `<h2 class="p-sub p-sub--home">${esc(group)}</h2>
      <div class="p-chips">${list.map(x => `<button type="button" data-staple="${esc(x)}" aria-pressed="${!!plan.home[x]}">${esc(x)}</button>`).join("")}</div>`).join("")}`;
  syncHome();
}
function syncHome() {
  const n = homeList().length;
  document.querySelectorAll("#planBody [data-staple]").forEach(b => b.setAttribute("aria-pressed", String(!!plan.home[b.dataset.staple])));
  $("#planDock").innerHTML = `<div><button type="button" class="p-main" data-leave>Fertig (${n === 1 ? "1 Zutat" : `${n} Zutaten`} ausgewählt)</button></div>`;
  measureDock();
}

function pageClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset, again = sel => $(`#planBody ${sel}`)?.focus({ preventScroll: true });
  if ("leave" in d) leavePage(planPage() === "release" ? SUGGEST_HASH : "#/plan");
  else if ("release" in d) goPage(RELEASE_HASH);
  else if (d.staple) {
    if (plan.home[d.staple]) delete plan.home[d.staple]; else plan.home[d.staple] = 1;
    savePlan();
    syncHome();
  }
  else if (d.freeId) {
    if (plan.auto[d.freeId]) delete plan.auto[d.freeId]; else plan.auto[d.freeId] = 1;
    savePlan();
    syncRelease();
  }
  else if ("all" in d) {
    const list = releaseList(), off = list.every(r => plan.auto[r.id]);
    changePlan(() => list.forEach(r => { if (off) delete plan.auto[r.id]; else plan.auto[r.id] = 1; }),
      `${releaseTab}: alle ${off ? "abgewählt" : "freigegeben"}`);
  }
  else if (d.tab) { releaseTab = d.tab; renderRelease(); again(`[data-tab="${d.tab}"]`); }
  else if ("take" in d) {
    const { list, people } = suggest;
    suggest = null;
    leavePage("#/plan");
    changePlan(() => list.forEach((id, i) => plan.meals.push({ id: newId() + i, step: 0, items: [recipeItem(BY_ID.get(id), people)] })),
      list.length === 1 ? "1 Mahlzeit eingeplant" : `${list.length} Mahlzeiten eingeplant`);
  }
  else {
    if (d.opt) suggest[d.opt] = Math.min(SUGGEST_MAX[d.opt], Math.max(1, suggest[d.opt] + Number(d.d)));
    else if ("light" in d) { suggest.light = !!d.light; suggest.list = []; suggest.seen.clear(); }
    else if ("swap" in d) swapSuggest(Number(d.swap));
    else if ("again" in d) { const old = new Set(suggest.list); suggest.list = []; fillSuggest(old); }
    else return;
    store.set(SUGGEST_KEY, { meals: suggest.meals, people: suggest.people, light: suggest.light });
    renderSuggest();
    if (d.opt) again(`[data-opt="${d.opt}"][data-d="${d.d}"]`);
    else if ("light" in d) again(`[data-light="${d.light}"]`);
    else if ("swap" in d) again(`[data-swap="${d.swap}"]`);
  }
}

/* Meldungen und Timer rücken über die Leiste am unteren Rand. */
const measureDock = () => document.documentElement.style.setProperty("--dock-h", $("#planDock").offsetHeight + "px");

function renderMenu() {
  const n = plan.meals.length;
  ["#menuCount", "#menuCountRail"].forEach(sel => set(sel, x => { x.textContent = n; x.hidden = n === 0; }));
  if (state.view !== "plan") return;
  if (draft) renderPick();
  else if (planPage() === "suggest") renderSuggest();
  else if (planPage() === "release") renderRelease();
  else if (planPage() === "home") renderHome();
  else { renderPlan(); renderKontoLine(); measureDock(); }
}

set("#menuview", n => n.addEventListener("click", e => draft ? pickClick(e) : planPage() ? pageClick(e) : planClick(e)));
/* Das Bild richtet sich nach der Breite. Nur die Höhe ändert sich, wenn die
   Handytastatur aufgeht – dann bleibt alles stehen. */
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  if (!draft) renderMenu(); else measureDock();
});

/* =========================================================================
   Konto und gemeinsamer Plan

   Freiwillig: Ohne Anmeldung bleibt der Plan auf diesem Gerät. Angemeldet
   teilen sich alle Geräte und alle Personen eines Haushalts einen Plan.
   Gespeichert wird immer zuerst hier, danach auf dem Server (Supabase, siehe
   supabase/schema.sql). Fehlt die Verbindung, läuft alles weiter und wird
   später nachgeholt.

   Haben zwei Geräte gleichzeitig geändert, wird je Mahlzeit zusammengeführt:
   "base" ist der zuletzt gemeinsame Stand, daran zeigt sich, wer was geändert
   hat. Haben beide dieselbe Mahlzeit geändert, gilt die eigene Änderung.
   ========================================================================= */
const SERVER = window.KONTO || {};      // Adresse und öffentlicher Schlüssel, assets/config.js
const KONTO_KEY = "konto.v1";
const SYNC_EVERY = 20000;

/* Nur bekannte Felder in fester Reihenfolge – so lassen sich Stände als Text
   vergleichen, und vom Server kommt nichts Unerwartetes in die Seite. */
function cleanState(x) {
  const num = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || min));
  const meal = (m, past) => {
    if (!m || !/^m\d+$/.test(m.id) || !Array.isArray(m.items)) return null;
    const items = m.items.filter(i => i && typeof i.id === "string" && i.id).slice(0, MAX_DISHES).map(i => {
      const o = { id: i.id.slice(0, 200), t: String(i.t || i.id).slice(0, 200) };
      if (i.n) o.n = num(i.n, 1, MAX_PORTIONS);
      return o;
    });
    if (!items.length) return null;
    const o = { id: m.id };
    if (m.set) o.set = String(m.set).slice(0, 80);
    o.step = num(m.step, 0, 2);
    o.items = items;
    if (past) o.at = num(m.at, 0, 1e14);
    return o;
  };
  const list = (l, past) => (Array.isArray(l) ? l : []).map(m => meal(m, past)).filter(Boolean);
  const flat = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {})
    .filter(([k, v]) => ok(k, v)).sort((a, b) => a[0] < b[0] ? -1 : 1));
  return {
    meals: list(x?.meals, false),
    past: list(x?.past, true),
    menus: list(x?.menus, false).filter(m => m.set),
    ratings: flat(x?.ratings, (k, v) => /^[^|]+\|[^|]*$/.test(k) && k.length < 400 && [1, 2, 3].includes(v)),
    auto: flat(x?.auto, (k, v) => k.length < 200 && v === 1),
    home: flat(x?.home, (k, v) => k.length < 200 && v === 1),
    cooked: flat(x?.cooked, (k, v) => typeof v === "number" && v > 0),
  };
}
const sameState = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeList(base, mine, theirs) {
  const map = l => new Map(l.map(m => [m.id, JSON.stringify(m)]));
  const ids = l => l.map(m => m.id);
  const B = map(base), M = map(mine), T = map(theirs);
  const same = (a, b) => a.join() === b.join();
  const common = l => ids(l).filter(id => B.has(id) && M.has(id) && T.has(id));
  /* Reihenfolge: Hat nur eine Seite etwas verschoben, gilt ihre. */
  const first = same(ids(theirs), ids(base)) ? mine
    : same(ids(mine), ids(base)) ? theirs
    : same(common(mine), common(base)) ? theirs : mine;
  const out = [];
  new Set([...ids(first), ...ids(mine), ...ids(theirs)]).forEach(id => {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    const x = m === t || m !== b && t === b ? m : m === b ? t : m || t;
    if (x) out.push(JSON.parse(x));
  });
  return out;
}

function mergeMap(base, mine, theirs) {
  const out = {};
  new Set([...Object.keys(mine), ...Object.keys(theirs)]).forEach(k => {
    const v = mine[k] === base[k] ? theirs[k] : mine[k];
    if (v) out[k] = v;
  });
  return out;
}

function mergeStates(base, mine, theirs) {
  const past = mergeList(base.past, mine.past, theirs.past).sort((a, b) => (b.at || 0) - (a.at || 0));
  const done = new Set(past.map(m => m.id));
  return cleanState({
    // Eine Seite hat sie gekocht, die andere noch geändert: gekocht gilt.
    meals: mergeList(base.meals, mine.meals, theirs.meals).filter(m => !done.has(m.id)),
    past,
    menus: mergeList(base.menus, mine.menus, theirs.menus),
    ratings: mergeMap(base.ratings, mine.ratings, theirs.ratings),
    auto: mergeMap(base.auto, mine.auto, theirs.auto),
    home: mergeMap(base.home, mine.home, theirs.home),
    cooked: mergeMap(base.cooked, mine.cooked, theirs.cooked),
  });
}

/* Erstes Zusammenführen ohne gemeinsamen Stand: alles behalten, Gleiches nur
   einmal. */
function joinStates(mine, theirs) {
  const key = m => m.items.map(i => i.id).sort().join() + "|" + (m.at ? new Date(m.at).toDateString() : "");
  const add = (a, b) => {
    const seen = new Set(b.flatMap(m => [m.id, key(m)]));
    return b.concat(a.filter(m => !seen.has(m.id) && !seen.has(key(m))));
  };
  const past = add(mine.past, theirs.past).sort((a, b) => (b.at || 0) - (a.at || 0));
  const done = new Set(past.map(m => m.id));
  const cooked = { ...theirs.cooked };
  Object.entries(mine.cooked).forEach(([k, v]) => { cooked[k] = Math.max(v, cooked[k] || 0); });
  // Aus einem früheren Haushalt kommen nur die eigenen Bewertungen mit.
  const own = Object.fromEntries(Object.entries(mine.ratings).filter(([k]) => k.endsWith("|" + me())));
  return cleanState({
    meals: add(mine.meals, theirs.meals).filter(m => !done.has(m.id)),
    past, cooked, menus: add(mine.menus, theirs.menus), ratings: { ...own, ...theirs.ratings },
    auto: { ...mine.auto, ...theirs.auto },
    home: { ...mine.home, ...theirs.home },
  });
}

const localState = () => cleanState({ ...plan, cooked: cookedLog });
function applyState(s) {
  if (sameState(s, localState())) return;
  plan = planFrom(s);
  cookedLog = s.cooked;
  store.set(PLAN_KEY, plan);
  store.set(COOKED_KEY, cookedLog);
  /* Offene Rezepte und die Auswahl bleiben unberührt, dort wird gerade gelesen
     oder getippt. Sie holen sich den neuen Stand beim Schließen. */
  if (draft || state.open || state.panel || state.menuCook) return;
  renderMenu();
  if (state.view === "list") render();
}

/* { email, session: { access, refresh, until }, household, code, members, base, version } */
let konto = store.get(KONTO_KEY, null) || {};
if (konto.base) konto.base = cleanState(konto.base);
const saveKonto = () => { store.set(KONTO_KEY, konto); showRatingSort(); refreshMarks(); };
/* "Beste Bewertung" gibt es nur mit Anmeldung. Entfernt statt versteckt, weil
   Safari versteckte Einträge trotzdem anzeigt. */
const ratingOption = $('#sort option[value="bewertung"]');
function showRatingSort() {
  if (konto.session) { if (!ratingOption.isConnected) $('#sort option[value="lange"]').before(ratingOption); return; }
  ratingOption.remove();
  if (state.sort === "bewertung") { state.sort = "title"; $("#sort").value = "title"; }
}
showRatingSort();
const signedIn = () => !!konto.session;
let syncState = "";          // "", "offline" oder "error"
let syncTimer = null, syncing = false, syncAgain = false;
let kontoRun = 0;            // steigt bei An- und Abmeldung: laufende Anfragen verfallen

class ServerError extends Error {
  constructor(status, body) { super(body?.message || body?.msg || String(status)); this.status = status; this.code = body?.code; }
}
async function request(path, { method = "GET", body, token, headers = {} } = {}) {
  const res = await fetch(SERVER.url + path, {
    method,
    headers: {
      apikey: SERVER.key,
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout?.(12000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ServerError(res.status, data);
  return data;
}
const toSession = d => ({ access: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in || 3600) * 1000 });

/* Jeder Erneuerungsschlüssel gilt einmal. Deshalb erneuert immer nur ein Tab,
   die anderen übernehmen dessen Ergebnis. */
async function refreshSession(old) {
  const work = async () => {
    const stored = store.get(KONTO_KEY, null)?.session;
    if (stored && stored.access !== old && stored.until > Date.now() + 60000) { konto.session = stored; return; }
    const run = kontoRun;
    try {
      const d = await request("/auth/v1/token?grant_type=refresh_token",
        { method: "POST", body: { refresh_token: (stored || konto.session).refresh } });
      if (run === kontoRun) { konto.session = toSession(d); saveKonto(); }
    } catch (e) {
      // Endgültig abgelaufen. Plan und gemeinsamer Stand bleiben fürs nächste Anmelden.
      if (run === kontoRun && e instanceof ServerError && [400, 401, 403].includes(e.status)) { konto.session = null; saveKonto(); }
      throw e;
    }
  };
  return navigator.locks ? navigator.locks.request("konto-refresh", work) : work();
}
async function call(path, options) {
  if (!konto.session) throw new ServerError(401);
  if (konto.session.until < Date.now() + 60000) await refreshSession(konto.session.access);
  const token = konto.session.access;
  try { return await request(path, { ...options, token }); }
  catch (e) {
    if (e.status !== 401) throw e;
    await refreshSession(token);
    return request(path, { ...options, token: konto.session.access });
  }
}

function setHousehold(h) {
  if (konto.household !== h.id) { konto.base = null; konto.version = -1; }
  Object.assign(konto, { household: h.id, code: h.code, members: h.members || [] });
  saveKonto();
}

function queueSync(ms = 500) {
  if (!SERVER.url || !signedIn()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncPlan, ms);
}

async function syncPlan() {
  if (!SERVER.url || !signedIn()) return;
  // Eine offene Rückfrage bezieht sich auf den angezeigten Plan.
  if ($("#planAsk").open) { queueSync(1000); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  const run = kontoRun;
  const check = () => { if (run !== kontoRun) throw new Error("abgelöst"); };
  try {
    for (let i = 0; i < 6; i++) {
      if (!konto.household) { const h = await call("/rest/v1/rpc/my_household", { method: "POST", body: {} }); check(); setHousehold(h); }
      const mine = `/rest/v1/plans?household_id=eq.${konto.household}`;
      const [row] = await call(`${mine}&version=neq.${konto.version}&select=data,version`);
      check();
      if ($("#planAsk").open) { queueSync(1000); return; }
      if (row) {
        const theirs = cleanState(row.data);
        /* Eine noch offene ältere App-Fassung speichert ohne die neueren Felder.
           Das heißt nicht, dass jemand deren Inhalt gelöscht hat. */
        const known = konto.base && cleanState({ ...konto.base, ...row.data });
        const merged = konto.base ? mergeStates(konto.base, localState(), known) : joinStates(localState(), theirs);
        konto.base = theirs;
        konto.version = row.version;
        applyState(merged);
        saveKonto();
        // Neuer Stand von außen: Vielleicht ist gerade jemand beigetreten.
        if ((konto.members || []).length < 2) { const h = await call("/rest/v1/rpc/my_household", { method: "POST", body: {} }); check(); setHousehold(h); }
      }
      const local = localState();
      if (konto.base && sameState(local, konto.base)) break;
      const [saved] = konto.base ? await call(`${mine}&version=eq.${konto.version}&select=version`,
        { method: "PATCH", body: { data: local }, headers: { Prefer: "return=representation" } }) : [];
      check();
      if (saved) { konto.base = local; konto.version = saved.version; saveKonto(); }
      // Weder neuer Stand noch Speichern möglich: Haushalt hat gewechselt.
      else if (!row) { const h = await call("/rest/v1/rpc/my_household", { method: "POST", body: {} }); check(); setHousehold(h); }
    }
    syncState = "";
  } catch (e) {
    if (run === kontoRun) syncState = e instanceof ServerError ? "error" : "offline";
  } finally {
    syncing = false;
    renderKontoLine();
    if (syncAgain) { syncAgain = false; queueSync(); }
  }
}

async function login(email, password) {
  const d = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  const mail = d.user?.email || email;
  // Der Plan eines anderen Kontos gehört nicht in dieses.
  if (konto.household && konto.email !== mail) clearLocalPlan();
  if (konto.email !== mail) konto = {};
  kontoRun++;
  Object.assign(konto, { email: mail, session: toSession(d) });
  saveKonto();
  setHousehold(await call("/rest/v1/rpc/my_household", { method: "POST", body: {} }));
  await syncPlan();
}
function clearLocalPlan() {
  konto = {};
  justCooked = null;
  applyState(cleanState({}));
}
async function logout() {
  await syncPlan();
  const open = !konto.base || !sameState(localState(), konto.base);
  const leave = () => {
    const token = konto.session?.access;
    kontoRun++;
    $("#toast").hidden = true;
    clearLocalPlan();
    saveKonto();
    renderMenu();
    if (token) request("/auth/v1/logout?scope=local", { method: "POST", token }).catch(() => {});
    toast("Abgemeldet. Der Plan bleibt im Konto gespeichert.");
  };
  $("#konto").close();
  if (open) ask("Einige Änderungen sind noch nicht übertragen und gehen beim Abmelden verloren.", [["Trotzdem abmelden", leave]]);
  else leave();
}

/* ---------- Anzeige ---------- */
function kontoText() {
  if (!konto.session) return konto.household ? ["Anmeldung abgelaufen", "Neu anmelden"] : ["Der Plan ist nur auf diesem Gerät.", "Anmelden und teilen"];
  if (syncState) return [syncState === "offline" ? "Keine Verbindung. Änderungen werden später übertragen." : "Abgleich gerade nicht möglich. Die App versucht es weiter.", "Konto"];
  const n = (konto.members || []).length;
  return [n > 1 ? `Gemeinsamer Plan mit ${n} Personen` : "Der Plan ist auf allen deinen Geräten.", "Konto"];
}
function renderKontoLine() {
  if (!SERVER.url || draft) return;
  let host = $("#kontoLine");
  if (!host) { host = el("p", "p-konto"); host.id = "kontoLine"; $("#planBody").append(host); }
  const [text, action] = kontoText();
  host.innerHTML = `<span>${esc(text)}</span><button type="button" class="p-link" data-konto>${action}</button>`;
}

const kontoField = (label, attrs) => `<label class="newrecipe__field"><span>${label}</span><input ${attrs}></label>`;
function openKonto(view) {
  const d = $("#konto");
  const status = `<p class="konto__status" role="status"></p>`;
  const close = `<button type="button" data-k="close">Schließen</button>`;
  const head = t => `<h2 id="kontoTitle">${t}</h2>`;
  const home = `<button type="button" data-k="home">Vorhandene Zutaten${homeList().length ? ` (${homeList().length})` : ""}</button>`;
  if (!signedIn()) d.innerHTML = `<form data-form="login">${head("Anmelden")}
      <p>Mit einem Konto ist dein Plan auf allen Geräten gleich, und ihr könnt gemeinsam planen. Konten gibt es auf Einladung.</p>
      ${kontoField("E-Mail", `name="email" type="email" autocomplete="username" required value="${esc(konto.email || "")}"`)}
      ${kontoField("Passwort", `name="password" type="password" autocomplete="current-password" required`)}
      ${status}<button class="konto__main">Anmelden</button></form>${home}${close}`;
  else if (view === "join") d.innerHTML = `<form data-form="join">${head("Haushalt beitreten")}
      <p>Den Code findet die andere Person in ihrem Konto. Deine geplanten Mahlzeiten kommen zum gemeinsamen Plan dazu.</p>
      ${kontoField("Code", `name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="20"`)}
      ${status}<button class="konto__main">Beitreten</button></form><button type="button" data-k="back">Zurück</button>`;
  else if (view === "password") d.innerHTML = `<form data-form="password">${head("Passwort ändern")}
      <input type="email" autocomplete="username" value="${esc(konto.email)}" hidden>
      ${kontoField("Neues Passwort", `name="password" type="password" autocomplete="new-password" required minlength="10"`)}
      <p>Mindestens 10 Zeichen.</p>
      ${status}<button class="konto__main">Speichern</button></form><button type="button" data-k="back">Zurück</button>`;
  else {
    const others = (konto.members || []).filter(m => m !== konto.email);
    d.innerHTML = `${head("Konto")}<p>Angemeldet als ${esc(konto.email)}.<br>${others.length
        ? `Gemeinsamer Plan mit ${esc(others.join(", "))}.` : "Der Plan gehört bisher nur dir."}</p>
      ${home}
      <p class="konto__join">Code zum Beitreten: <strong class="konto__code">${esc((konto.code || "").replace(/(.{4})(?=.)/g, "$1 "))}</strong></p>
      <button type="button" data-k="copy">Code kopieren</button>
      <button type="button" data-k="join">Anderem Haushalt beitreten</button>
      <button type="button" data-k="password">Passwort ändern</button>
      <button type="button" data-k="logout">Abmelden</button>${close}`;
  }
  if (!d.open) d.showModal();
}

const KONTO_ACTIONS = {
  login: f => login(f.email.trim(), f.password).then(() => toast("Angemeldet")),
  join: async f => {
    await syncPlan();
    setHousehold(await call("/rest/v1/rpc/join_household", { method: "POST", body: { p_code: f.code } }));
    await syncPlan();
    toast("Ihr plant jetzt gemeinsam");
  },
  password: f => call("/auth/v1/user", { method: "PUT", body: { password: f.password } }).then(() => toast("Passwort geändert")),
};
function kontoError(form, e) {
  if (!(e instanceof ServerError)) return "Keine Verbindung. Bitte später nochmal versuchen.";
  if (e.status === 429) return "Zu viele Versuche. Bitte kurz warten.";
  if (form === "login" && e.status === 400) return "E-Mail oder Passwort stimmt nicht.";
  if (form === "join" && e.code === "P0002") return "Diesen Code gibt es nicht.";
  if (form === "password" && e.status === 422) return "Dieses Passwort wird nicht angenommen. Bitte ein anderes wählen.";
  return "Hat nicht geklappt. Bitte später nochmal versuchen.";
}

if (SERVER.url) {
  const d = $("#konto");
  d.addEventListener("click", e => {
    const k = e.target.closest("[data-k]")?.dataset.k;
    const box = d.getBoundingClientRect();
    const beside = e.target === d && (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right);
    if (beside || k === "close") d.close();
    else if (k === "back") openKonto();
    else if (k === "join" || k === "password") openKonto(k);
    else if (k === "logout") logout();
    else if (k === "home") { d.close(); goPage(HOME_HASH); }
    else if (k === "copy") navigator.clipboard.writeText(konto.code).then(() => { e.target.textContent = "Code kopiert"; }, () => {});
  });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target, kind = form.dataset.form, b = form.querySelector(".konto__main"), s = form.querySelector(".konto__status");
    b.disabled = true;
    s.textContent = "Einen Moment …";
    try {
      await KONTO_ACTIONS[kind](Object.fromEntries(new FormData(form)));
      d.close();
      renderMenu();
    } catch (err) {
      s.textContent = kontoError(kind, err);
      b.disabled = false;
    }
  });
  /* Änderungen der anderen holen, solange die App sichtbar ist. */
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") queueSync(0); });
  window.addEventListener("online", () => queueSync(0));
  setInterval(() => { if (document.visibilityState === "visible") queueSync(0); }, SYNC_EVERY);
  // Beim Öffnen prüfen, wer zum Haushalt gehört, und abgleichen.
  if (signedIn()) call("/rest/v1/rpc/my_household", { method: "POST", body: {} })
    .then(setHousehold, () => {}).then(() => { renderKontoLine(); queueSync(0); });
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
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  c.innerHTML = `<div class="card__body">
    <h3 class="card__title">${mark(d.title)} <span class="card__draft">${d.status === "sent" ? "Entwurf" : "Nicht gesendet"}</span></h3>
    <p class="card__spec">
      ${d.time ? `<span>${d.time} min</span>` : ""}
      <span>${d.ingredients.length ? ""
        : d.photos?.length ? (d.photos.length === 1 ? "als Foto" : `${d.photos.length} Fotos`) : "als Text eingefügt"}</span>
    </p></div>`;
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
  if (draft && !skipHistory) leavePick();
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

/* Die Monsieur-Cuisine-App nimmt keine Links an (die Webseite hat weder für
   Apple noch für Google eine Verknüpfung hinterlegt, Stand Januar 2027). Auf dem
   Handy führt deshalb nur die Seite im App Store oder Play Store zu ihr. */
const MC_STORE = /android/i.test(navigator.userAgent) ? ["Play Store", "https://play.google.com/store/apps/details?id=com.monsieurcuisine.companion"]
  : /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    ? ["App Store", "https://apps.apple.com/de/app/monsieur-cuisine-app/id1577138369"] : null;

/* Hinweise zur gewählten Zubereitung: Link zum geführten Rezept, Obergrenze
   für das Gerät, allgemeiner Hinweis. */
function variantNotes(v) {
  const notes = [
    v.max && state.servings > v.max && `In den Mixbehälter passen höchstens ${v.max} Portionen. Koche in mehreren Durchgängen oder wähle die andere Zubereitung.`,
    v.note,
  ].filter(Boolean);
  const link = (href, label) => `<a class="ghost-btn variants__link" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
  return (v.link ? `<div class="variants__links">${MC_STORE ? link(MC_STORE[1], `App über den ${MC_STORE[0]} öffnen`) : ""}${
    link(v.link, "Rezept im Browser öffnen")}</div>` : "")
    + notes.map(n => `<p class="ing-note">${esc(n)}</p>`).join("");
}

function renderSheet() {
  termsSeen.clear();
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
          <button data-act="menu" class="ghost-btn nowrap" aria-pressed="${onPlan(r.id)}">${planLabel(r)}</button>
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
        ${r.lead ? `<p class="p-lead p-lead--sheet">${LEAD_ICON}<span>${esc(r.lead)}</span></p>` : ""}
    ${lastCooked(r.id) ? `<p class="sheet__cooked">Zuletzt gekocht ${fmtAgo(lastCooked(r.id))}</p>` : ""}
        ${allMenus().filter(m => m.recipes.includes(r)).map(m => {
          const n = setPlanned(m), all = n === m.recipes.length;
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
            </div>${variantNotes(variants[vi])}` : ""}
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

          ${signedIn() ? `
          <div class="block sheet__own">
            <h2 class="block__title">Bewertung und Planung</h2>
            <p>Deine Bewertung</p>
            <div>${rateButtons(r.id, r.title)}${otherRatings(r.id).map(([p, n]) =>
              `<span class="rate__other">${esc(p.split("@")[0])}: ${ratingLabel(n)}</span>`).join("")}</div>
            <p>In automatische Vorschläge aufnehmen</p>
            <div>${autoButtons(r)}<span class="rate__other">Gilt für alle in eurem Haushalt</span></div>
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
    if (a === "menu") planRecipe(r, state.servings);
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
  sheet.querySelectorAll("[data-plan-menu]").forEach(b => b.onclick = () => toggleWholeMenu(b.dataset.planMenu));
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
   Mehrere Gerichte kochen
   Alle Gerichte einer geplanten Mahlzeit (#/k/<id>) oder eines Menüs, das
   nicht geplant ist (#/m/<Name>), auf einer Seite als ein Ablauf:
   erst alles, was vorher erledigt werden kann (Vortag, bei Teig auch früher),
   dann der Essenstag. Am Essenstag kommt zuerst, was warten kann (Dessert,
   Dips, Gebäck), danach die warmen Gerichte – das längste zuerst, damit alles
   ungefähr gleichzeitig fertig wird. Jedes Gericht hat seine eigene
   Portionszahl; bei einer geplanten Mahlzeit ist es dieselbe wie im Plan.
   Fortschritt gilt wie beim Rezept für die Sitzung.
   ========================================================================= */
const menuProgress = new Map();
const VORTAG = /vortag/i;
const WAITS = new Set(["Dessert", "Snack", "Backen"]);

function saveMenuProgress() {
  const c = state.menuCook;
  if (c) menuProgress.set(c.hash, { ...c, checked: new Set(c.checked), ing: new Set(c.ing) });
}

/* Name und Rezepte der offenen Ansicht. Die Mahlzeit wird jedes Mal im Plan
   nachgeschlagen, damit Änderungen dort ankommen. */
function cookSource(c) {
  const m = c.meal && plan.meals.find(x => x.id === c.meal);
  if (m) return { name: mealName(m), recipes: cookable(m).map(recipeOf) };
  return c.set ? menuOf(c.set) : null;
}

/* Ist das Menü eingeplant, gelten Gerichte und Portionen aus dem Plan. */
function openMenuCook(name) {
  const m = setMeal(name);
  if (m && cookable(m).length > 1) openMealCook(m.id);
  else openCook({ set: name }, "#/m/" + encodeURIComponent(name));
}
const openMealCook = id => openCook({ meal: id }, "#/k/" + id);

function openCook(source, hash) {
  const m = cookSource(source);
  if (!m) return;
  saveProgress();
  saveMenuProgress();
  state.open = null;
  state.panel = null;
  state.menuCook = menuProgress.get(hash) || {
    ...source, hash,
    off: new Set(),      // hier abgewählte Gerichte
    n: Object.fromEntries((m.items || []).map(i => [i.id, i.n])), // Portionen, solange nichts geplant ist
    openIng: new Set(),  // aufgeklappte Zutaten
    // Vorbereiten am Vortag, wenn ein Gang das ohnehin als Standard vorsieht.
    ahead: m.recipes.some(r => VORTAG.test(r.stepVariants?.[0]?.name || "")),
    checked: new Set(), ing: new Set(),
    cook: !!source.meal, // "Kochen starten" im Plan: große Schrift, Bildschirm bleibt an
  };
  if (state.menuCook.cook) requestWakeLock();
  document.body.classList.add("locked");
  if (location.hash !== hash) history.pushState({ cook: true }, "", hash);
  renderMenuCook();
  $("#sheet").scrollTop = 0;
}

function cookPortions(c, r) {
  const it = c.meal && plan.meals.find(x => x.id === c.meal)?.items.find(i => i.id === r.id);
  return it ? portionsOf(it) : c.n[r.id] || r.servings || 1;
}
function setCookPortions(c, r, n) {
  const it = c.meal && plan.meals.find(x => x.id === c.meal)?.items.find(i => i.id === r.id);
  if (it) { it.n = n; savePlan(); } else c.n[r.id] = n;
}

function menuCookPlan(c, m) {
  const dishes = m.recipes.filter(r => !c.off.has(r.id));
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
  termsSeen.clear();
  const c = state.menuCook;
  const m = c && cookSource(c);
  if (!m) return;
  const sheet = $("#sheet");
  sheet.hidden = false;
  sheet.classList.toggle("cook", c.cook);
  sheet.style.setProperty("--accent", "var(--ink)");
  const { dishes, before, day, after } = menuCookPlan(c, m);
  const portions = r => cookPortions(c, r);
  const factor = r => r.servings ? portions(r) / r.servings : 1;
  const same = sameNumber(dishes.map(portions));
  const total = before.concat(day, after).reduce((n, x) => n + x.g.items.length, 0);
  const done = [...c.checked].filter(k => dishes.some(r => k.startsWith(r.id + "|"))).length;
  const canAhead = m.recipes.some(r => (r.stepVariants || []).some(v => VORTAG.test(v.name)));

  const stepBtn = (r, s, key, n, note = "") =>
    `<button class="step" data-mstep="${esc(key)}" data-rid="${esc(r.id)}" aria-pressed="${c.checked.has(key)}">
      <span class="step__n"><span>${String(n).padStart(2, "0")}</span></span>
      <span class="step__body">${s.label ? `<span class="step__label">${esc(s.label)}</span>` : ""}${stepText(s, factor(r))}${note}</span>
    </button>`;
  const cookStepper = (key, n, label) => `<div class="stepper" role="group" aria-label="Portionen ${esc(label)}">
      <button type="button" data-mless="${esc(key)}" aria-label="${esc(label)}: weniger Portionen" ${n === 1 ? "disabled" : ""}>−</button>
      <span class="servings__val"${n ? "" : ` aria-label="unterschiedlich"`}>${n || "–"}</span>
      <button type="button" data-mmore="${esc(key)}" aria-label="${esc(label)}: mehr Portionen" ${n === MAX_PORTIONS ? "disabled" : ""}>+</button>
    </div>`;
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
        <p class="sheet__eyebrow">Zusammen kochen <span class="sheet__time">· ${dishCount(dishes.length)}</span></p>
        <h1 class="sheet__title">${esc(m.name)}</h1>
        <div class="mcook__dishes" role="group" aria-label="Gerichte auswählen">
          ${m.recipes.map(r => `<button type="button" class="dish" data-mdish="${esc(r.id)}" aria-pressed="${!c.off.has(r.id)}">${esc(r.title)}</button>`).join("")}
        </div>
        <div class="mcook__controls">
          <div class="servings">
            <div><div class="servings__label">${dishes.length > 1 ? "Portionen für alle" : "Portionen"}</div></div>
            ${cookStepper("*", same, "Alle Gerichte")}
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
            <details class="mcook__ing" data-inglist="${esc(r.id)}" ${c.openIng.has(r.id) ? "open" : ""} style="--accent:${accent(r.category)}">
              <summary><span class="mcook__dot"></span>${esc(r.title)}
                <span class="mcook__n">${portions(r)} Port.</span></summary>
              <div class="mcook__portions"><span>Portionen</span>${cookStepper(r.id, portions(r), r.title)}</div>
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
            <h2 class="block__title">Reihenfolge beim Servieren</h2>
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
  });
  sheet.querySelectorAll("[data-mdish]").forEach(b => b.onclick = () => {
    const id = b.dataset.mdish;
    if (!c.off.has(id)) {
      if (dishes.length === 1) return;  // ein Gericht bleibt immer
      c.off.add(id);
    } else c.off.delete(id);
    keepScroll(() => {});
  });
  sheet.querySelectorAll("[data-mless], [data-mmore]").forEach(b => b.onclick = () => {
    const k = "mless" in b.dataset ? "mless" : "mmore", key = b.dataset[k], step = k === "mless" ? -1 : 1;
    keepScroll(() => {
      if (key === "*") { const n = stepAll(dishes.map(portions), step); dishes.forEach(r => setCookPortions(c, r, n)); }
      else { const r = BY_ID.get(key); setCookPortions(c, r, clampPortions(portions(r) + step)); }
    });
    sheet.querySelector(`[data-${k}="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  });
  sheet.querySelectorAll("[data-inglist]").forEach(d => d.ontoggle = () =>
    d.open ? c.openIng.add(d.dataset.inglist) : c.openIng.delete(d.dataset.inglist));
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
    openRecipe(b.dataset.mopen, portions(BY_ID.get(b.dataset.mopen)));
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
  if (e.key === "/" && state.view === "list" && !e.target.closest?.("input, textarea")) { e.preventDefault(); $("#search").focus(); }
  if (e.key === "Escape" && !$("dialog[open]") && (state.open || state.panel || state.menuCook)) closeRecipe();
});

/* Adresse → Ansicht: Rezept, Entwurf oder das Formular für ein neues Rezept. */
function openFromHash() {
  const m = location.hash.match(/^#\/r\/(.+)$/);
  if (m) { openRecipe(decodeURIComponent(m[1])); return true; }
  const mc = location.hash.match(/^#\/m\/(.+)$/);
  if (mc && menuOf(decodeURIComponent(mc[1]))) { openMenuCook(decodeURIComponent(mc[1])); return true; }
  const k = location.hash.match(/^#\/k\/(.+)$/);
  if (k && plan.meals.some(m => m.id === k[1])) { openMealCook(k[1]); return true; }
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

/* Ansicht hinter der Adresse. Eine Auswahl oder Mahlzeit, die es nicht mehr
   gibt (neu geladen, schon gekocht), führt zum Plan. */
function viewFromHash() {
  const gone = (location.hash === PICK_HASH && !draft) || (planPage() && planPage() !== "home" && !signedIn()) ||
    (/^#\/k\//.test(location.hash) && !plan.meals.some(m => location.hash === "#/k/" + m.id));
  if (gone) history.replaceState({}, "", "#/plan");
  return /^#\/(plan|k\/)/.test(location.hash) ? "plan" : "list";
}

window.addEventListener("popstate", () => {
  if (draft && location.hash !== PICK_HASH) leavePick();
  if (openFromHash()) return;
  if (state.open || state.panel || state.menuCook) closeRecipe(true);
  setView(viewFromHash(), true);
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
render();
renderMenu();
setView(viewFromHash(), true);
if (!takeShared()) openFromHash();

})();
