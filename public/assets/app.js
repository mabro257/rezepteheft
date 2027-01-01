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

/* ---------- Symbole ----------
   Eine Familie: 24er Raster, Linie 1,5, runde Enden, Farbe vom Text. Neue
   Symbole hier ergänzen, keine Zeichen aus der Schrift und keine Emojis. */
const ICONS = {
  book: '<path d="M12 6.5C10.2 5 7.6 4.5 4 4.5v13.5c3.6 0 6.2.5 8 2 1.800-1.500 4.400-2 8-2V4.500c-3.600 0-6.200.500-8 2Z"/><path d="M12 6.500V20"/>',
  calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
  calplus: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4M12 12.500v5M9.500 15h5"/>',
  auto: '<path d="M5 11.500a7 7 0 0 1 12-4.500l2 2m0-4v4h-4M19 12.500a7 7 0 0 1-12 4.500l-2-2m0 4v-4h4"/>',
  calcheck: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4m-6.500 7.500 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>',
  filter: '<path d="M4 8h9M18 8h2M4 16h2M11 16h9"/><circle cx="15.500" cy="8" r="2.500"/><circle cx="8.500" cy="16" r="2.500"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.500"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  next: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  grip: '<path d="M5 9.500h14M5 14.500h14"/>',
  plus: '<path d="M12 5.500v13M5.500 12h13"/>',
  minus: '<path d="M5.500 12h13"/>',
  close: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>',
  timer: '<circle cx="12" cy="13.500" r="6.500"/><path d="M12 10v3.500l2 1.500M10 3.500h4"/>',
  down: '<path d="m6.500 9.500 5.500 5.500 5.500-5.500"/>',
  check: '<path d="m5.500 12.500 4.500 4.500 8.500-10"/>',
  pot: '<path d="M5 10.500h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4ZM5 12.500H3M21 12.500h-2M9 4.500v2.500M12 4v3M15 4.500v2.500"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11M4.500 7h.01M4.500 12h.01M4.500 17h.01"/>',
  bag: '<path d="M6 8.500h12l1 11.500H5ZM9 10.500V7a3 3 0 0 1 6 0v3.500"/>',
  pause: '<path d="M9 6.500v11M15 6.500v11"/>',
  play: '<path d="M8.500 6v12l9.500-6Z"/>',
  camera: '<path d="M4 8.500h3.500L9 6h6l1.500 2.500H20v10.500H4Z"/><circle cx="12" cy="13.500" r="3.500"/>',
};
const ic = (name, cls = "") => `<svg class="ic${cls && " " + cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
document.querySelectorAll("[data-ic]").forEach(n => n.insertAdjacentHTML("afterbegin", ic(n.dataset.ic)));

/* Zeichnung eines Gerichts; ohne Bild steht ein Topf da. */
const pic = (r, cls = "s") => r?.image
  ? `<img class="pic ${cls}" src="${esc(r.image)}" alt="" loading="lazy" decoding="async">`
  : `<span class="pic ${cls} pic--none">${ic("pot")}</span>`;
/* Aufklappbarer Bereich. key merkt sich den Zustand über das Neuzeichnen hinweg. */
const disc = (key, title, body, open) => `<details class="disc" data-disc="${esc(key)}"${open ? " open" : ""}>
  <summary>${title}${ic("down")}</summary><div class="disc__in">${body}</div></details>`;

/* ---------- Glasrand ----------
   Lichtbrechung am Rand schwebender Elemente: eine Verschiebungskarte je
   Größe. Nur Chrome und Edge können das; andere Browser zeigen Unschärfe und
   Lichtkante aus style.css. Große Flächen bleiben ohne, sonst wird es langsam. */
const LENS = new Map();
function refract() {
  document.querySelectorAll(".glass:not(dialog)").forEach(g => {
    const w = g.offsetWidth, h = g.offsetHeight;
    if (!w || h > 72 || g.dataset.lens === w + "x" + h) return;
    g.dataset.lens = w + "x" + h;
    const r = Math.min(parseFloat(getComputedStyle(g).borderTopLeftRadius) || 0, w / 2, h / 2), key = `${w}-${h}-${r}`;
    if (!LENS.has(key)) {
      const id = "l" + LENS.size, edge = 14;
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d"), d = x.createImageData(w, h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const px = i + .5 - w / 2, py = j + .5 - h / 2, qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r;
        const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)), dist = -(out + Math.min(Math.max(qx, qy), 0) - r);
        let nx = 0, ny = 0;
        if (qx > 0 && qy > 0) { nx = qx / out; ny = qy / out; } else if (qx > qy) nx = 1; else ny = 1;
        const f = dist < edge ? Math.pow(1 - Math.max(dist, 0) / edge, 2) : 0, k = (j * w + i) * 4;
        d.data[k] = 128 - 127 * nx * Math.sign(px) * f; d.data[k + 1] = 128 - 127 * ny * Math.sign(py) * f; d.data[k + 2] = 128; d.data[k + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      $("#lens").insertAdjacentHTML("beforeend", `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="44" xChannelSelector="R" yChannelSelector="G"/></filter>`);
      LENS.set(key, id);
    }
    g.style.setProperty("--lens", `blur(5px) url(#${LENS.get(key)}) saturate(1.5)`);
  });
}
if (/Chrome\//.test(navigator.userAgent) && !matchMedia("(prefers-reduced-transparency: reduce)").matches) {
  const start = () => {
    refract();
    new MutationObserver(refract).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    window.addEventListener("resize", refract);
  };
  document.fonts?.ready ? document.fonts.ready.then(start) : start();
}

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
  openPanelBox(`<h2 class="head" id="planAskTitle">${esc(title)}</h2><p>${esc(text)}</p><button type="button" class="opt opt--close" data-close>Schließen</button>`);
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
    const label = p.unit ? `${q}\u00A0${esc(p.unit)}` : q;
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
    (fixes.length ? `Nichts gefunden. Meintest du <button type="button" class="txt">${esc(fixed)}</button>?`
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

/* Filter: Häufiges ist direkt wählbar, der Rest hinter "Alle 7". */
const showAll = { cat: false, tag: false };
function renderFacets() {
  const count = pick => {
    const m = new Map();
    RECIPES.forEach(r => pick(r).forEach(x => m.set(x, (m.get(x) || 0) + 1)));
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de")).map(x => x[0]);
  };
  const fill = (host, kind, names, top, on, toggle) => {
    if (!host) return;
    const shown = showAll[kind] ? names : names.filter((x, i) => i < top || on(x));
    host.innerHTML = "";
    shown.forEach(x => {
      const b = el("button", "chip", ic("check", "ic--on") + esc(x));
      b.type = "button";
      b.setAttribute("aria-pressed", String(on(x)));
      b.onclick = () => { toggle(x); render(); [...host.children].find(c => c.textContent === x)?.focus(); };
      host.append(b);
    });
    if (names.length <= top) return;
    const more = el("button", "chip", showAll[kind] ? "Weniger" : `Alle ${names.length}`);
    more.type = "button";
    more.onclick = () => { showAll[kind] = !showAll[kind]; renderFacets(); host.lastChild.focus(); };
    host.append(more);
  };
  fill($("#catList"), "cat", count(r => [r.category]), 4, x => state.cat === x, x => { state.cat = state.cat === x ? null : x; });
  fill($("#tagList"), "tag", count(r => r.tags || []), 5, x => state.tags.has(x), x => { state.tags.has(x) ? state.tags.delete(x) : state.tags.add(x); });
}

/* Angaben unter dem Namen. Bewertung (bei mehreren Personen der Durchschnitt)
   und das Kalender-Symbol für automatische Vorschläge nur mit Anmeldung. */
function cardMeta(r) {
  const l = allRatings(r.id), n = l.length ? Math.round(l.reduce((a, b) => a + b) / l.length) : 0;
  return [r.time && `${r.time} Min.`, r.kcal && `${r.kcal} kcal/100 g`, n && `<span class="key">${ratingLabel(n)}</span>`,
    onPlan(r.id) && `<span class="key">geplant</span>`].filter(Boolean).join(" · ");
}
const autoMark = id => signedIn() && plan.auto[id]
  ? `<span role="img" aria-label="In automatischen Vorschlägen" title="In automatischen Vorschlägen">${ic("auto")}</span>` : "";
const refreshMarks = () => document.querySelectorAll(".row[data-id]").forEach(c => {
  c.querySelector(".row__meta").innerHTML = cardMeta(BY_ID.get(c.dataset.id));
  c.querySelector(".row__auto").innerHTML = autoMark(c.dataset.id);
});

function card(r, missing = []) {
  const c = el("article", "row");
  c.dataset.id = r.id;
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  const hint = state.terms.length ? hitHint(r, missing) : "";
  c.innerHTML = `${pic(r)}<div class="row__t">
    <h2 class="head">${mark(r.title)}</h2>
    ${hint ? `<p class="cap">${hint}</p>` : ""}
    ${missing.length ? `<p class="cap">Es fehlt: ${missing.map(t => esc(state.typed[t] || t)).join(", ")}</p>` : ""}
    <p class="cap row__meta">${cardMeta(r)}</p>
    ${state.sort === "lange" && lastCooked(r.id) ? `<p class="cap">Zuletzt gekocht ${fmtAgo(lastCooked(r.id))}</p>` : ""}
    </div><span class="row__auto">${autoMark(r.id)}</span>`;
  c.onclick = () => openRecipe(r.id);
  c.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRecipe(r.id); } };
  return c;
}

/* =========================================================================
   Aktive Filter
   Die Filter liegen in einem Dialog. Was gesetzt ist, steht deshalb als
   lösbarer Chip über der Liste – sonst bliebe unklar, warum Rezepte fehlen.
   ========================================================================= */
const SORT_TEXT = { title: "A bis Z", time: "kürzeste zuerst", kcal: "wenigste Kalorien zuerst",
  ingredients: "wenigste Zutaten zuerst", bewertung: "beste Bewertung zuerst", lange: "lange nicht gekocht zuerst" };

function activeFilters() {
  const list = [];
  if (state.cat) list.push({ label: state.cat, drop: () => { state.cat = null; } });
  state.tags.forEach(t => list.push({ label: t, drop: () => state.tags.delete(t) }));
  if (state.maxTime < 120) list.push({ label: `Bis ${state.maxTime} Min.`, drop: () => {
    state.maxTime = 120; set("#timeRange", n => { n.value = 120; });
  } });
  return list;
}

function renderActiveFilters(count) {
  const filters = activeFilters(), n = filters.length;
  set("#filterCount", b => { b.hidden = !n; b.textContent = n; });
  set("#filterToggle", b => b.setAttribute("aria-label", n ? `Filter, ${n} aktiv` : "Filter"));
  set("#railDone", b => { b.textContent = count === 1 ? "1 Rezept anzeigen" : `${count} Rezepte anzeigen`; });
  const host = $("#activeFilters");
  if (!host) return;
  host.hidden = !n;
  host.innerHTML = "";
  filters.forEach(f => {
    const b = el("button", "chip", esc(f.label) + ic("close"));
    b.type = "button";
    b.setAttribute("aria-label", `Filter ${f.label} entfernen`);
    b.onclick = () => { f.drop(); render(); };
    host.append(b);
  });
  if (n > 1) {
    const all = el("button", "txt", "Alle lösen");
    all.type = "button";
    all.onclick = () => { clearFilters(); render(); };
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
    n.textContent = (list.length === RECIPES.length ? `${list.length} Rezepte` : `${list.length} von ${RECIPES.length} Rezepten`) +
      (state.terms.length ? "" : ", " + SORT_TEXT[state.sort]);
  });
  const shownDrafts = drafts.filter(draftMatches);
  const hits = list.length + shownDrafts.length;
  set("#searchCount", n => {
    n.hidden = !state.q;
    n.textContent = hits === 1 ? "1 Treffer" : `${hits} Treffer`;
  });
  set("#searchClear", n => n.setAttribute("aria-label", state.q ? "Suche leeren" : "Suche schließen"));
  document.body.classList.toggle("has-query", !!state.q);
  set("#timeOut", n => { n.textContent = state.maxTime >= 120 ? "beliebig" : `bis ${state.maxTime} Min.`; });
  set("#timeRange", n => n.style.setProperty("--v", (state.maxTime - 5) / 1.15 + "%"));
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
   bestellen"). Ein Tag ist freiwillig (day), ohne Tag zählt die
   Reihenfolge des Einplanens (schedule).

   Gespeichert wird im Browser dieses Geräts. Wer angemeldet ist, gleicht den
   Plan zusätzlich mit seinem Haushalt ab (Abschnitt "Konto").

   plan = {
     meals: [{ id, set?, step, day?, items: [{ id, t, n? }], done? }],   set = Menüname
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
/* ---------- Tage im Essensplan ----------
   Ein Tag ist freiwillig: m.day ist ein Datum wie "2027-01-04" oder fehlt.
   Gerechnet wird mit Tagen ab heute (0 = heute, 1 = morgen). */
const isoDay = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, "0")).join("-");
};
const dayOf = m => m.day ? -daysAgo(m.day + "T00:00") : null;
const fmtDay = (n, options) => new Date(isoDay(n) + "T00:00").toLocaleDateString("de-DE", options);
const dayName = n => ({ "-1": "Gestern", 0: "Heute", 1: "Morgen" })[n] ||
  fmtDay(n, n > 1 && n < 7 ? { weekday: "long" } : { weekday: "long", day: "numeric", month: "long" });
const dayShort = n => n >= -1 && n <= 1 ? dayName(n)
  : n > 1 && n < 7 ? fmtDay(n, { weekday: "short" }) : fmtDay(n, { weekday: "short", day: "numeric", month: "numeric" }).replace(".,", "");
const dayInText = n => n >= -1 && n <= 1 ? dayName(n).toLowerCase() : dayName(n);
/* Mahlzeiten in der Reihenfolge, in der sie gekocht werden: erst nach Tag,
   dann ohne Tag in der Reihenfolge des Einplanens. */
const schedule = () => plan.meals.map((m, i) => [m, i])
  .sort((a, b) => (a[0].day || "9").localeCompare(b[0].day || "9") || a[1] - b[1]).map(x => x[0]);

/* "Vorlauf:" aus der Rezeptdatei in Tage vorher und Aufgabe zerlegen:
   "Teig 2 Tage vorher ansetzen" wird zu 2, "2 Tage vorher", "Teig ansetzen". */
const LEAD_WHEN = /(?:am besten )?((\d+) Tage? vorher|am (?:Vortag|Vorabend)) /i;
function leadParts(r) {
  const x = r.lead.match(LEAD_WHEN);
  return x ? { before: Number(x[2]) || 1, when: x[1], text: r.lead.replace(x[0], "") } : { before: 0, when: "", text: r.lead };
}
/* Bei mehreren Gerichten steht dabei, welches gemeint ist. */
const withDish = (m, i, text) => m.items.length > 1 ? `${titleOf(i)}: ${text.replace(/^Mindestens/, "mindestens")}` : text;
/* Was vor dem Kochen zu tun ist. day: Tag, an dem es anfällt. */
const preps = m => m.items.filter(i => recipeOf(i)?.lead).map(i => {
  const x = leadParts(recipeOf(i)), day = dayOf(m);
  return { ...x, m, id: i.id, day: day === null ? null : day - x.before, done: !!m.done?.includes(i.id),
    title: withDish(m, i, x.text) };
});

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
const rateButtons = (id, title) => `<span class="seg" role="group" aria-label="Deine Bewertung: ${esc(title)}">${
  RATINGS.map(([n, label]) => `<button type="button" data-rate="${esc(id)}" data-n="${n}" aria-pressed="${myRating(id) === n}">${label}</button>`).join("")}</span>`;

/* Nur freigegebene Gerichte kommen in die automatische Planung.
   Gilt für den ganzen Haushalt; ohne Angabe: Nein. */
const autoButtons = r => `<span class="seg" role="group" aria-label="In automatische Vorschläge aufnehmen">${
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
  const given = plan.ratings[key] !== n;
  if (given) plan.ratings[key] = n; else delete plan.ratings[key];
  savePlan();
  // Im Hinweis nach dem Kochen: Sind alle Gerichte bewertet, ist er erledigt.
  const box = justCooked;
  if (given && box && b.closest(".done") && cookable(box.meal).every(i => myRating(i.id))) setTimeout(() => {
    if (justCooked !== box) return;
    justCooked = null;
    renderMenu();
    toast("Bewertung gespeichert");
  }, 400);
  document.querySelectorAll(`[data-rate="${CSS.escape(id)}"]`).forEach(x => x.setAttribute("aria-pressed", String(Number(x.dataset.n) === myRating(id))));
  // In "Noch nicht bewertet" rückt das nächste Gericht nach.
  if (given && b.closest("#unrated")) setTimeout(() => {
    if (!b.isConnected || !myRating(id)) return;
    renderMenu();
    $("#unrated [data-rate]")?.focus({ preventScroll: true });
    toast("Bewertung gespeichert", "Rückgängig", () => { delete plan.ratings[key]; savePlan(); renderMenu(); });
  }, 400);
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
function changePlan(change, message, label, action) {
  const before = localState();
  change();
  const after = localState();
  savePlan();
  refreshPlan();
  if (label) { toast(message, label, action); return; }
  toast(message, "Rückgängig", () => {
    // Nur diese Änderung zurücknehmen, nicht, was inzwischen von anderen kam.
    plan = planFrom(mergeStates(after, before, localState()));
    savePlan();
    refreshPlan();
  });
}

/* Eine neue Mahlzeit einplanen. Statt "Rückgängig" gibt es gleich die Wahl des
   Tages; entfernen lässt sie sich im Plan. */
function addMeal(m, message) {
  m.id = newId();
  if (m.day) changePlan(() => plan.meals.push(m), message);
  else changePlan(() => plan.meals.push(m), message, "Tag wählen", () => askDay(m.id));
}
function setDay(id, day) {
  const m = plan.meals.find(x => x.id === id);
  if (!m || (m.day || "") === day) return;
  changePlan(() => { if (day) m.day = day; else delete m.day; },
    day ? `${mealName(m)} ist für ${dayInText(dayOf({ day }))} geplant` : `${mealName(m)} ist ohne Tag geplant`);
}
/* Im Plan verschieben: in einen Tag ("" = ohne Tag) und dort vor eine andere
   Mahlzeit oder ans Ende. */
function moveMeal(id, day, before) {
  const m = plan.meals.find(x => x.id === id);
  if (!m) return;
  const order = l => l.map(x => x.id).join(), old = m.day || "";
  const rest = plan.meals.filter(x => x !== m), same = rest.filter(x => (x.day || "") === day);
  const next = same.find(x => x.id === before), last = same[same.length - 1];
  const at = next ? rest.indexOf(next) : last ? rest.indexOf(last) + 1 : rest.length;
  const list = [...rest.slice(0, at), m, ...rest.slice(at)];
  if (old === day && order(list.filter(x => (x.day || "") === day)) === order(plan.meals.filter(x => (x.day || "") === day))) return;
  changePlan(() => {
    plan.meals = list;
    if (day) m.day = day; else delete m.day;
  }, old === day ? "Reihenfolge geändert" : day ? `${mealName(m)} ist für ${dayInText(dayOf({ day }))} geplant` : `${mealName(m)} ist ohne Tag geplant`);
}
/* Zwei Wochen voraus. Liegt der Tag außerhalb, steht er zusätzlich davor. */
function dayChips(m) {
  const now = dayOf(m), list = Array.from({ length: 14 }, (_, i) => i);
  if (now !== null && !list.includes(now)) list.unshift(now);
  const chip = (day, label, name) => `<button type="button" class="chip" data-day="${day}" aria-label="${name}" aria-pressed="${(m.day || "") === day}">${label}</button>`;
  return chip("", "Ohne Tag", "Ohne Tag") + list.map(n => chip(isoDay(n), dayShort(n), dayName(n))).join("");
}
function askDay(id) {
  const m = plan.meals.find(x => x.id === id);
  if (!m) return;
  const d = openPanelBox(`<h2 class="head" id="planAskTitle">Wann möchtest du kochen?</h2><p class="cap">${esc(mealName(m))}</p>
    <div class="chips gap16">${dayChips(m)}</div><button type="button" class="opt opt--close" data-close>Abbrechen</button>`);
  d.onclick = e => {
    const b = e.target.closest("[data-day]");
    if (b || e.target === d || e.target.closest("[data-close]")) d.close();
    if (b) setDay(id, b.dataset.day);
  };
}

/* ---------- Auswahl von unten ("Was möchtest du tun?") ----------
   Alles Nachrangige einer Ansicht steckt hier, hinter den drei Punkten.
   options: [Text, Aktion, Link]. Mit Link öffnet sich ein neuer Tab. */
function openPanelBox(html) {
  const d = $("#planAsk");
  d.innerHTML = html;
  d.onclick = e => { if (e.target === d || e.target.closest("[data-close]")) d.close(); };
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  return d;
}
function ask(title, options) {
  const d = openPanelBox(`<h2 class="head" id="planAskTitle">${esc(title)}</h2>${options.map(([label, , href], i) => href
    ? `<a class="opt" data-i="${i}" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`
    : `<button type="button" class="opt" data-i="${i}">${esc(label)}</button>`).join("")}
    <button type="button" class="opt opt--close" data-i="-1">Abbrechen</button>`);
  d.onclick = e => {
    const b = e.target.closest("button, a");
    if (!b && e.target !== d) return;   // Tipp daneben schließt, Tipp auf den Titel nicht
    d.close();
    options[b?.dataset.i]?.[1]?.();
  };
}

/* Wie ask, aber mit einem Namensfeld. check gibt einen Fehlertext zurück. */
function askName(title, value, check, save) {
  const d = openPanelBox(`<form><h2 class="head" id="planAskTitle">${esc(title)}</h2>
    <label class="field"><span class="cap">Name</span><input name="name" autocomplete="off" maxlength="40" required value="${esc(value)}"></label>
    <p class="status" role="status"></p><button class="cta pill">Speichern</button></form>
    <button type="button" class="opt opt--close" data-close>Abbrechen</button>`);
  d.onclick = e => { if (e.target.closest("[data-close]")) d.close(); };
  d.querySelector("form").onsubmit = e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim().replace(/\s+/g, " ");
    const error = name ? check(name) : "Bitte einen Namen eintragen.";
    if (error) { d.querySelector(".status").textContent = error; return; }
    d.close();
    save(name);
  };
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
const planLabel = r => onPlan(r.id) ? "Eingeplant" : "Einplanen";

/* Ist der Plan leer, wird sofort eingeplant. Sonst ist offen, ob das Gericht
   zu einer geplanten Mahlzeit gehört oder eine eigene wird. */
function planRecipe(r, servings) {
  const own = () => addMeal({ step: 0, items: [recipeItem(r, servings)] }, `${r.title} eingeplant`);
  if (!plan.meals.length) { own(); return; }
  const has = m => m.items.some(i => i.id === r.id);
  ask(r.title, [
    ["Als eigene Mahlzeit einplanen", own],
    ...schedule().filter(m => !has(m) && m.items.length < MAX_DISHES).map(m =>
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
  const text = `${name}: ${dishCount(rest.length)} eingeplant`;
  if (m) changePlan(() => { m.items.push(...rest); m.step = 0; }, text);
  else addMeal({ set: name, step: 0, items: rest }, text);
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

/* ---------- Bild einer Mahlzeit: die Gerichte nebeneinander ---------- */
function mealPicture(items, size) {
  const n = items.length;
  const [p, cols] = size === "set" ? (n === 1 ? [120, 1] : n <= 4 ? [56, 2] : [40, 3])
    : n === 1 ? [64, 1] : [32, 2];
  const list = size === "s" ? items.slice(0, 4) : items.slice(0, MAX_DISHES);
  return `<span class="planpic planpic--${size}" aria-hidden="true" style="--p:${p}px${size === "s" ? "" : `;max-width:${cols * p}px`}">${
    list.map(i => pic(recipeOf(i), "")).join("")}</span>`;
}

/* ---------- Plan ---------- */
/* Direkt nach "Als gekocht markieren": Rückgängig und der Weg zum Vorschlag,
   solange man noch weiß, was nicht gepasst hat. Nur Fehler und Verbesserungen –
   kein "gerne wieder", das wäre nur Rauschen in den Vorschlägen. */
let justCooked = null;   // { meal, before } – Mahlzeit und vorherige Zeitpunkte
let allPast = false, pastOpen = false, unratedOpen = false;

function cookedBox() {
  if (!justCooked) return "";
  return `<div class="done" role="status">
    <div class="bar"><p><strong>${esc(mealName(justCooked.meal))}</strong> ist gekocht. ${signedIn() ? "Wie war es?" : "Stimmte etwas nicht oder geht etwas besser?"}</p>
      <button type="button" class="round" data-cookedok aria-label="Hinweis schließen">${ic("close")}</button></div>
    ${!signedIn() ? "" : `<ul>${cookable(justCooked.meal).map(i => `<li>${cookable(justCooked.meal).length > 1 ? `<span>${esc(titleOf(i))}</span>` : ""}${rateButtons(i.id, titleOf(i))}</li>`).join("")}</ul>`}
    <div class="bar"><button type="button" class="txt" data-improve>Verbesserung melden</button>
      <button type="button" class="txt" data-uncook>Rückgängig</button></div>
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
  showFeedback();
}
function showFeedback() {
  const d = $("#sheet").querySelector("#feedback");
  if (!d) return;
  d.open = true;
  d.scrollIntoView({ block: "start" });
  d.querySelector("textarea").focus({ preventScroll: true });
}

/* Hinweis an der Mahlzeit, soweit er nicht als eigener Eintrag im Ablauf steht. */
function leadLines(m) {
  if (m.step === 2) return "";   // schon beim Kochen
  const own = new Set(flowPreps(m).map(p => p.id));
  return preps(m).filter(p => !p.done && !own.has(p.id)).map(p =>
    `<span class="lead">${ic("timer")}<span>${esc(withDish(m, m.items.find(i => i.id === p.id), recipeOf(p).lead))}</span></span>`).join("");
}
/* Eigene Einträge im Ablauf: nur mit Tag. Fällt die Vorbereitung auf den
   Kochtag und gibt es nur ein Gericht, genügt der Hinweis an der Mahlzeit. */
const flowPreps = m => m.step === 2 || !(dayOf(m) >= 0) || !m.day ? []
  : preps(m).filter(p => (p.before || m.items.length > 1) && !(p.done && p.day < 0));

/* Ein Regler für alle Stellen. less/more: Namen der data-Attribute. */
const stepper = (less, more, key, n, label, max, unit = "Portionen") => `<span class="stepper" role="group" aria-label="${unit}: ${esc(label)}">
  <button type="button" data-${less}="${esc(key)}" aria-label="${esc(label)}: weniger ${unit}"${n === 1 ? " disabled" : ""}>${ic("minus")}</button>
  <output${n ? "" : ` aria-label="unterschiedlich"`}>${n || "–"}</output>
  <button type="button" data-${more}="${esc(key)}" aria-label="${esc(label)}: mehr ${unit}"${n === max ? " disabled" : ""}>${ic("plus")}</button></span>`;
const portionStepper = (key, n, label) => stepper("less", "more", key, n, label, MAX_PORTIONS);

const sameNumber = list => new Set(list).size === 1 ? list[0] : 0;
/* Neue Zahlen für "Portionen für alle". Sind sie verschieden, vereinheitlicht
   der erste Tipp auf die häufigste – sonst gingen eigene Zahlen still verloren. */
function stepAll(list, step) {
  if (sameNumber(list)) return clampPortions(list[0] + step);
  const count = n => list.filter(x => x === n).length;
  return [...list].sort((a, b) => count(b) - count(a))[0];
}

/* Gekochte Gerichte der letzten 60 Tage ohne eigene Bewertung, neueste zuerst.
   Was gerade im Hinweis nach dem Kochen steht, fehlt hier. */
function unratedSection() {
  if (!signedIn()) return "";
  const asked = new Set((justCooked?.meal.items || []).map(i => i.id));
  const list = RECIPES.filter(r => lastCooked(r.id) && daysAgo(lastCooked(r.id)) <= 60 && !myRating(r.id) && !asked.has(r.id))
    .sort((a, b) => lastCooked(b.id) - lastCooked(a.id));
  if (!list.length) return "";
  return `<section id="unrated">${disc("unrated", `Noch nicht bewertet (${list.length})`, `<ul>${list.slice(0, 5).map(r => `
      <li class="unrated"><p>${esc(r.title)}</p><p class="cap">${fmtAgo(lastCooked(r.id))} gekocht</p>${rateButtons(r.id, r.title)}</li>`).join("")}</ul>${
    list.length > 5 ? `<p class="cap">Weitere folgen, sobald du bewertet hast.</p>` : ""}`, unratedOpen)}</section>`;
}

function pastSection() {
  if (!plan.past.length) return "";
  const list = allPast ? plan.past : plan.past.slice(0, 5);
  return `<section>${disc("past", "Zuletzt gekocht", `<ul>${list.map(m => `
      <li class="planrow"><button type="button" data-past="${m.id}">${esc(mealName(m))}${m.at ? `<span class="cap"><br>${fmtAgo(m.at)}</span>` : ""}</button>
        <button type="button" class="txt" data-again="${m.id}" aria-label="${esc(mealName(m))} erneut planen">Erneut planen</button></li>`).join("")}</ul>
    ${plan.past.length > list.length ? `<button type="button" class="txt" data-allpast>Alle ${plan.past.length} anzeigen</button>` : ""}`, pastOpen)}</section>`;
}

/* "45 Min. · 2 Portionen", "3 Gerichte, je 2 Portionen" */
function mealInfo(m) {
  const list = cookable(m), n = sameNumber(list.map(portionsOf)), p = `${n} ${n === 1 ? "Portion" : "Portionen"}`;
  if (!list.length) return "Ohne Rezept";
  if (m.items.length > 1) return dishCount(m.items.length) + (n ? `, je ${p}` : "");
  const time = recipeOf(m.items[0]).time;
  return (time ? `${time} Min. · ` : "") + p;
}
const mealState = m => !cookable(m).length ? "" : `<span class="cap state">${ic(["bag", "check", "pot"][m.step || 0])}${
  ["Noch nicht an Bring! gesendet", "An Bring! gesendet", "Kochen gestartet"][m.step || 0]}</span>`;

/* Der nächste Schritt einer Mahlzeit als Hauptknopf, dazu die Alternative. */
function mealActions(m, cls) {
  const n = cookable(m).length, main = `cta pill ${cls}`, second = "txt center";
  const shop = (c, label) => `<a class="${c}" data-shop="${m.id}" href="${esc(shopLink([m]))}" target="_blank" rel="noopener">${label}</a>`;
  const btn = (c, act, label) => `<button type="button" class="${c}" data-${act}="${m.id}">${label}</button>`;
  return !n ? [btn(main, "done", "Als erledigt markieren"), ""]
    : !m.step ? [shop(main, ic("bag") + "Zutaten an Bring! senden"), btn(second, "cook", "Direkt kochen")]
    : m.step === 1 ? [btn(main, "cook", ic("pot") + (n > 1 ? "Gemeinsam kochen" : "Kochen starten")), shop(second, "Nochmal an Bring! senden")]
    : [btn(main, "done", ic("check") + "Als gekocht markieren"), btn(second, "cook", "Weiterkochen")];
}

const prepRow = (p, note) => `<button type="button" class="prep" data-prep="${esc(p.id)}" data-of="${p.m.id}" aria-pressed="${p.done}">
  <span class="box">${ic("check")}</span><span><span>${esc(p.title)}</span>${note ? `<span class="cap">${esc(note)}</span>` : ""}</span></button>`;
const late = p => p.before && p.day !== null && p.day < 0 && !p.done ? `möglichst sofort, eigentlich ${p.when}` : "";

/* Ein Tag ohne Mahlzeit: antippen plant direkt für diesen Tag. */
const freeDay = n => `<section class="day day--free" data-slot="${isoDay(n)}"><button type="button" class="free" data-planday="${isoDay(n)}" aria-label="Für ${dayInText(n)} planen"><span>${dayName(n)}</span>${ic("plus")}</button></section>`;

/* ---------- Mahlzeiten verschieben ----------
   Am Griff ziehen. Nur der Griff sperrt das Scrollen, der Rest der Zeile
   nicht. Währenddessen wird nicht neu gezeichnet (dragging). */
let dragging = false, dragEnd = 0;
function startDrag(e, grip) {
  const item = grip.closest("[data-item]"), id = grip.dataset.grip, flow = $("#planBody .flow"), x0 = e.clientX, y0 = e.clientY;
  let y = y0, frame = 0, ghost = null, target = null;
  const mark = document.createElement("div");
  mark.className = "mark";
  const begin = () => {
    dragging = true;
    ghost = document.createElement("div");
    ghost.className = "glass ghost";
    ghost.textContent = mealName(plan.meals.find(m => m.id === id) || { items: [{ id: "", t: "" }] });
    document.body.append(ghost);
    item.classList.add("item--drag");
    /* Fehlende Ziele unten anfügen, damit sich oben nichts verschiebt. */
    const has = s => flow.querySelector(`[data-slot="${s}"]`);
    for (let n = 0; n < 7; n++) if (!has(isoDay(n))) flow.insertAdjacentHTML("beforeend", freeDay(n));
    if (!has("")) flow.insertAdjacentHTML("beforeend", `<section class="day day--open day--free" data-slot=""><p class="free">Ohne Tag</p></section>`);
    loop();
  };
  const aim = () => {
    ghost.style.transform = `translateY(${Math.round(y)}px)`;
    const gap = s => { const r = s.getBoundingClientRect(); return y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; };
    const slots = [...flow.querySelectorAll("[data-slot]")], slot = slots.reduce((a, b) => gap(b) < gap(a) ? b : a);
    const items = [...slot.querySelectorAll("[data-item]")].filter(x => x !== item);
    const before = items.find(x => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; });
    slots.forEach(s => s.classList.toggle("day--drop", s === slot));
    if (before) before.before(mark); else if (items.length) items[items.length - 1].after(mark); else slot.append(mark);
    target = { day: slot.dataset.slot, before: before?.dataset.item };
  };
  const loop = () => {
    if (y < 96) window.scrollBy(0, -8); else if (y > innerHeight - 128) window.scrollBy(0, 8);
    aim();
    frame = requestAnimationFrame(loop);
  };
  const move = ev => {
    y = ev.clientY;
    if (!dragging && Math.hypot(ev.clientX - x0, y - y0) > 6) begin();
  };
  const end = commit => {
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", drop);
    grip.removeEventListener("pointercancel", stop);
    document.removeEventListener("keydown", key, true);
    if (!dragging) return;
    cancelAnimationFrame(frame);
    ghost.remove();
    dragging = false;
    dragEnd = Date.now();
    renderMenu();
    if (commit && target) moveMeal(id, target.day, target.before);
  };
  const drop = () => end(true), stop = () => end(false);
  const key = ev => { if (ev.key === "Escape") { ev.stopPropagation(); stop(); } };
  grip.setPointerCapture?.(e.pointerId);
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", drop);
  grip.addEventListener("pointercancel", stop);
  document.addEventListener("keydown", key, true);
}
/* Pfeiltasten am Griff: ein Tag früher oder später, nach zwei Wochen "Ohne Tag". */
function gripKey(e) {
  const grip = e.target.closest?.("[data-grip]");
  if (!grip || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  const id = grip.dataset.grip, now = dayOf(plan.meals.find(m => m.id === id)), up = e.key === "ArrowUp";
  const n = now === null ? (up ? 13 : 14) : Math.max(0, now + (up ? -1 : 1));
  moveMeal(id, n > 13 ? "" : isoDay(n));
  $(`#planBody [data-grip="${id}"]`)?.focus();
}

/* Der Plan als Ablauf: nach Tagen, am Ende "Ohne Tag". Hervorgehoben ist nur
   die nächste Mahlzeit. Hat noch keine einen Tag: "Als Nächstes" und "Danach". */
function renderPlan() {
  const host = $("#planBody"), list = schedule(), first = list[0];
  $("#planDock").innerHTML = "";
  if (!first) {
    host.innerHTML = `${cookedBox()}<div class="top"><h1 class="title">Noch nichts geplant</h1></div>
      <p class="mut gap8">Wähle einzelne Gerichte oder ein ganzes Menü.${SERVER.url ? "" : " Der Plan bleibt auf diesem Gerät."}</p>
      <button type="button" class="cta pill wide" data-new>Gericht oder Menü planen</button>${
      signedIn() ? `<button type="button" class="txt center" data-suggest>Plan vorschlagen lassen</button>` : ""}${unratedSection()}${pastSection()}`;
    return;
  }
  // Was am Kochtag selbst vorzubereiten ist, steht direkt über der Mahlzeit.
  const row = m => flowPreps(m).filter(p => !p.before).map(p => prepRow(p, "")).join("") +
    `<div class="item${m === first ? " next" : ""}" data-item="${m.id}">${card(m)}<button type="button" class="round grip" data-grip="${m.id}"
      aria-label="${esc(mealName(m))} verschieben" aria-describedby="gripHelp">${ic("grip")}</button></div>`;
  const card = m => {
    if (m === first) {
      const [main, second] = mealActions(m, "wide");
      return `<button type="button" class="next__m" data-open="${m.id}">${mealPicture(m.items, "s")}
        <span><span class="head">${esc(mealName(m))}</span><span class="cap gap8">${mealInfo(m)}</span>${leadLines(m)}</span></button>${main}${second}`;
    }
    return `<button type="button" class="row" data-open="${m.id}">${mealPicture(m.items, "s")}
      <span class="row__t"><span>${esc(mealName(m))}</span><span class="cap">${mealInfo(m)}</span>${leadLines(m)}${mealState(m)}</span></button>`;
  };
  // slot: Tag, auf den hier verschoben werden kann. Vergangene Tage haben keinen.
  const group = (title, slot, meals, tasks = []) => `<section class="day${meals.includes(first) ? " day--now" : ""}${title === "Ohne Tag" ? " day--open" : ""}"${slot === null ? "" : ` data-slot="${slot}"`}>
    ${slot && !meals.length ? `<div class="bar day__bar"><h2 class="head">${title}</h2><button type="button" class="round" data-planday="${slot}" aria-label="Für ${dayInText(dayOf({ day: slot }))} planen">${ic("plus")}</button></div>`
      : `<h2 class="head">${title}</h2>`}${tasks.join("")}${meals.map(row).join("")}</section>`;
  const dated = list.filter(m => m.day), free = list.filter(m => !m.day), tasks = dated.flatMap(flowPreps).filter(p => p.before);
  // Mit Tagen: eine Woche ab heute vollständig, danach bis zur letzten Mahlzeit.
  const past = dated.map(dayOf).filter(n => n < 0), last = Math.max(6, ...dated.map(dayOf));
  const days = !dated.length ? [] : [...new Set(past), ...Array.from({ length: last + 1 }, (_, i) => i)];
  const flow = days.map(n => !dated.some(m => dayOf(m) === n) && !tasks.some(p => Math.max(0, p.day) === n) ? freeDay(n)
    : group(dayName(n), n < 0 ? null : isoDay(n), dated.filter(m => dayOf(m) === n), tasks.filter(p => Math.max(0, p.day) === n).map(p =>
    prepRow(p, [late(p), `für ${dayInText(dayOf(p.m))}: ${mealName(p.m)}`].filter(Boolean).join(" · "))))).join("") +
    (!free.length ? "" : dated.length ? group("Ohne Tag", "", free)
      : group("Als Nächstes", "", free.slice(0, 1)) + (free.length > 1 ? group("Danach", "", free.slice(1)) : ""));
  const open = list.filter(x => !x.step && cookable(x).length);
  host.innerHTML = `${cookedBox()}<div class="top"><h1 class="title">Essensplan</h1>
      <p class="mut gap8">${list.length === 1 ? "1 Mahlzeit" : `${list.length} Mahlzeiten`}</p></div>
    <p class="sr-only" id="gripHelp">Ziehen verschiebt die Mahlzeit, Antippen öffnet die Tage. Mit den Pfeiltasten geht es tageweise.</p>
    <div class="cols"><div class="flow">${flow}</div><div>
      ${open.length > 1 ? `<button type="button" class="line gap16" data-shopmany>${ic("bag")}Für mehrere Mahlzeiten einkaufen</button>` : ""}
      ${unratedSection()}${pastSection()}</div></div>`;
}

/* ---------- Eine Mahlzeit: Tag, Gerichte, Portionen, Vorbereitung ---------- */
const MEAL_HASH = "#/plan/mahlzeit/";
const openedMeal = () => plan.meals.find(m => location.hash === MEAL_HASH + m.id);
let planTop = 0;   // Stelle im Plan, zu der "Zurück" führt
function openMeal(id) {
  planTop = window.scrollY;
  goPage(MEAL_HASH + id);
}
function renderMeal(m) {
  const cook = cookable(m), [main, second] = mealActions(m, "grow"), same = sameNumber(cook.map(portionsOf));
  const tasks = preps(m), many = m.items.length > 1;
  const note = p => late(p) || (p.before ? (p.day === null ? p.when : `${dayName(p.day)}, ${p.when}`) : "");
  $("#planBody").innerHTML = `<button type="button" class="glass round topr" data-mealmore aria-label="Mehr" aria-haspopup="dialog">${ic("more")}</button>
    <div class="meal"><div class="top"><h1 class="title">${esc(mealName(m))}</h1><div class="gap8">${mealState(m)}</div></div>
    <section><h2 class="head">Tag</h2><div class="days">${dayChips(m)}</div></section>
    <section><h2 class="head">${many ? "Gerichte und Portionen" : cook.length ? "Gericht und Portionen" : "Gericht"}</h2><ul>${
      cook.length > 1 ? `<li class="planrow"><span><b>Portionen für alle</b></span>${portionStepper("*", same, "Alle Gerichte")}</li>` : ""}${
      m.items.map(i => {
        const r = recipeOf(i);
        return `<li class="row row--still">${r ? pic(r) : ""}${r || many ? `<button type="button" class="row__t" data-dish="${esc(i.id)}">` : `<span class="row__t">`}<span>${esc(titleOf(i))}</span>${
          r?.time ? `<span class="cap">${r.time} Min.</span>` : ""}${r || many ? "</button>" : "</span>"}${r ? portionStepper(i.id, portionsOf(i), titleOf(i)) : ""}</li>`;
      }).join("")}</ul></section>
    ${tasks.length && m.step !== 2 ? `<section><h2 class="head">Vorbereiten</h2><div class="gap8">${tasks.map(p => prepRow(p, note(p))).join("")}</div></section>` : ""}
    ${second ? `<div class="gap16">${second}</div>` : ""}</div>`;
  $("#planDock").innerHTML = subDock("data-leave", "Zurück", main);
  const days = $("#planBody .days"), on = days.querySelector('[aria-pressed="true"]');
  days.scrollLeft = on.offsetLeft - 120;
}
function mealMore(m) {
  const list = schedule();
  ask(mealName(m), [
    ...(list[0] !== m && !list[0].day ? [["Als Nächstes kochen", () =>
      changePlan(() => { plan.meals = [m, ...plan.meals.filter(o => o.id !== m.id)]; }, `${mealName(m)} ist als Nächstes dran`)]] : []),
    ["Gerichte ändern", () => openPick(m)],
    ...(canSaveMenu(m) ? [["Als Menü speichern", () => saveAsMenu(m)]] : []),
    ["Aus dem Plan entfernen", () => changePlan(() => { plan.meals = plan.meals.filter(o => o.id !== m.id); }, `${mealName(m)} entfernt`)],
  ]);
}

/* Einkauf für mehrere Mahlzeiten. Vorausgewählt sind die mit Tag, gibt es
   keine, alle. */
function askShop() {
  const list = schedule().filter(x => !x.step && cookable(x).length), dated = list.filter(x => x.day);
  const on = new Set((dated.length ? dated : list).map(x => x.id));
  const d = openPanelBox(`<h2 class="head" id="planAskTitle">Für welche Mahlzeiten einkaufen?</h2>${list.map(m => `
    <button type="button" class="row" data-shoppick="${m.id}">${mealPicture(m.items, "s")}<span class="row__t"><span>${esc(mealName(m))}</span>
      <span class="cap">${m.day ? dayName(dayOf(m)) : "Ohne Tag"}</span></span>${tick}</button>`).join("")}
    <a class="cta pill" data-shopgo target="_blank" rel="noopener"></a><button type="button" class="opt opt--close" data-close>Abbrechen</button>`);
  const chosen = () => list.filter(m => on.has(m.id));
  const sync = () => {
    d.querySelectorAll("[data-shoppick]").forEach(b => b.setAttribute("aria-pressed", String(on.has(b.dataset.shoppick))));
    const a = d.querySelector("[data-shopgo]"), n = on.size;
    a.textContent = !n ? "Nichts ausgewählt" : n === 1 ? "Zutaten für 1 Mahlzeit senden" : `Zutaten für ${n} Mahlzeiten senden`;
    a.setAttribute("aria-disabled", String(!n));
    if (n) a.href = shopLink(chosen()); else a.removeAttribute("href");
  };
  sync();
  d.onclick = e => {
    const b = e.target.closest("[data-shoppick]");
    if (b) { const id = b.dataset.shoppick; if (on.has(id)) on.delete(id); else on.add(id); sync(); return; }
    if (e.target.closest("[data-shopgo]")) {
      if (!on.size) return;
      // Der Plan kann inzwischen abgeglichen sein: über die Kennung suchen.
      plan.meals.forEach(m => { if (on.has(m.id) && !m.step) m.step = 1; });
      savePlan();
      setTimeout(() => { d.close(); refreshPlan(); }, 0);
      return;
    }
    if (e.target === d || e.target.closest("[data-close]")) d.close();
  };
}

const planMore = () => ask("Essensplan", [
  ["Gericht oder Menü planen", () => openPick()],
  ...(signedIn() ? [["Plan vorschlagen lassen", () => openSuggest()]] : []),
  ...kontoOption(),
]);
const kontoOption = () => SERVER.url ? [[kontoText()[1], () => openKonto()]] : [];
const listMore = () => ask("Mehr", [["Rezept einreichen", openForm], ...kontoOption()]);

/* Aus einer Mahlzeit geöffnet, führt das Schließen dorthin zurück. */
const backToMeal = () => history.replaceState({ ...history.state, fromMenu: true }, "");
function openFromPlan(it) {
  const sub = !!openedMeal();
  openRecipe(it.id, portionsOf(it));
  if (sub) backToMeal();
}

/* Ein Rezept öffnet sich im Kochmodus, mehrere als ein gemeinsamer Ablauf. */
function cookMeal(m) {
  const list = cookable(m);
  if (!list.length) return;
  m.step = 2;
  savePlan();
  if (list.length > 1) { const sub = !!openedMeal(); openMealCook(m.id); if (sub) backToMeal(); return; }
  openFromPlan(list[0]);
  state.fromPlan = true;
  if (!state.cook) startCook();
}

function planClick(e) {
  const b = e.target.closest("button, a");
  if (!b) return;
  const d = b.dataset, id = d.shop || d.cook || d.done || d.of;
  const m = id ? plan.meals.find(x => x.id === id) : openedMeal();
  const again = sel => $(`#planBody ${sel}`)?.focus({ preventScroll: true });
  if ("new" in d) openPick();
  else if (d.planday) openPick(null, d.planday);
  else if (d.grip) { if (Date.now() - dragEnd > 300) askDay(d.grip); }
  else if ("suggest" in d) openSuggest();
  else if ("leave" in d) leavePage("#/plan");
  else if (d.open) openMeal(d.open);
  else if ("mealmore" in d) mealMore(m);
  else if ("day" in d) { setDay(m.id, d.day); again('.days [aria-pressed="true"]'); }
  else if (d.prep) {
    const p = preps(m).find(x => x.id === d.prep);
    const tick = () => {
      const done = new Set(m.done || []);
      if (p.done) done.delete(p.id); else done.add(p.id);
      if (done.size) m.done = [...done].sort(); else delete m.done;
    };
    // Verspätetes verschwindet abgehakt aus dem Ablauf, deshalb mit Rückgängig.
    if (!planPage() && !p.done && p.day < 0) changePlan(tick, `${p.title}: erledigt`);
    else { tick(); savePlan(); renderMenu(); }
    again(`[data-of="${m.id}"][data-prep="${CSS.escape(d.prep)}"]`);
  }
  else if ("shopmany" in d) askShop();
  else if (d.shop) { if (!m.step) { m.step = 1; savePlan(); } setTimeout(refreshPlan, 0); }   // der Link braucht sein Element noch
  else if (d.cook) cookMeal(m);
  else if (d.done) markCooked(m);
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
    if (m.items.length === 1) { openFromPlan(it); return; }
    ask(titleOf(it), [
      ...(recipeOf(it) ? [["Rezept öffnen", () => openFromPlan(it)]] : []),
      ["Aus dem Plan entfernen", () => removeDish(m.id, it.id)],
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
  const { at, day, done, ...copy } = JSON.parse(JSON.stringify(x));
  addMeal({ ...copy, step: 0 }, `${mealName(x)} eingeplant`);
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

function openPick(m, day) {
  draft = m ? JSON.parse(JSON.stringify(m)) : { items: [], ...(day ? { day } : {}) };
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
  else addMeal({ ...x, step: 0 }, `${mealName(x)} ${x.day ? `für ${dayInText(dayOf(x))} ` : ""}eingeplant`);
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

const tick = `<span class="tick">${ic("check")}</span>`;
const cookedNote = r => { const at = lastCooked(r.id); return at && daysAgo(at) < 14 ? `${fmtAgo(at)} gekocht` : ""; };
const dishRow = (r, note) => `<button type="button" class="row" data-pick="${esc(r.id)}" aria-pressed="${inDraft(r.id)}">
  ${pic(r)}<span class="row__t"><span>${esc(r.title)}</span><span class="cap">${[cookedNote(r), ...(note ? [note] : [r.time && `${r.time} Min.`, ratingText(r.id), r.lead])].filter(Boolean).map(esc).join(" · ")}</span></span>${tick}</button>`;

/* Unterseiten des Plans: unten Abbrechen oder Zurück und die Hauptaktion. */
const subDock = (act, leave, main, above = "") => `${above}<button type="button" class="glass round big" ${act} aria-label="${leave}">${ic(leave === "Zurück" ? "back" : "close")}</button>${main}`;

function renderPick() {
  $("#planBody").innerHTML = `<h1 class="title">${draft.id ? "Gerichte ändern" : draft.day ? `Gerichte für ${dayInText(dayOf(draft))}` : "Gerichte auswählen"}</h1>
    <input class="find" id="pickSearch" type="search" enterkeyhint="search" autocomplete="off" maxlength="80"
      placeholder="Gericht suchen oder eintragen" aria-label="Gericht suchen oder eintragen" value="${esc(pickQuery)}">
    ${signedIn() && !draft.id ? `<button type="button" class="txt" data-suggest>Plan vorschlagen lassen</button>` : ""}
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
    $("#pickHits").innerHTML = `<button type="button" class="line gap16" data-free>${ic("plus")}„${esc(q)}“ ohne Rezept eintragen</button>
      <div class="rows gap8">${pickHits(q).map(r => dishRow(r)).join("")}</div>`;
    return;
  }
  $("#pickHits").innerHTML = `<section><h2 class="head">Menüs</h2><div class="sets">${allMenus().map(s => `
      <button type="button" class="set" data-set="${esc(s.name)}" aria-pressed="${setPicked(s)}">
        ${mealPicture(s.recipes.map(r => recipeItem(r)), "set")}
        <span>${esc(s.name)}</span><span class="cap gap8">${setPicked(s) ? "ausgewählt" : dishCount(s.recipes.length)}</span></button>`).join("")}</div>${
      ownMenus().length ? `<button type="button" class="txt" data-manage>Eigene Menüs verwalten</button>` : ""}</section>
    <section><h2 class="head">Einzelne Gerichte</h2><div class="glass filters" id="pickTabs"></div><div id="pickList"></div></section>`;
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
    $("#pickList").innerHTML = `<p class="mut gap16">${hits.length
      ? "Diese Gerichte verbrauchen dieselben frischen Zutaten wie dein Plan."
      : "Dazu passt gerade kein weiteres Gericht."}</p>
      <div class="rows">${hits.map(h => dishRow(h.r, "nutzt auch " + h.shared.join(", "))).join("")}</div>`;
    return;
  }
  $("#pickList").innerHTML = `<div class="rows">${RECIPES.filter(r => tabOf(r) === pickTab)
    .sort((a, b) => a.title.localeCompare(b.title, "de")).map(r => dishRow(r)).join("")}</div>`;
}
function renderPickDock() {
  const n = draft.items.length, dock = $("#planDock"), x = dock.querySelector(".picked")?.scrollLeft || 0;
  dock.innerHTML = subDock("data-cancel", "Abbrechen", `<button type="button" class="cta pill grow" data-save${n ? "" : " disabled"}>${
      !n ? "Noch nichts ausgewählt" : draft.id ? "Änderungen übernehmen" : `${dishCount(n)} einplanen`}</button>`,
    n ? `<div class="glass picked">${draft.items.map(i => `
      <button type="button" data-drop="${esc(i.id)}" aria-label="${esc(titleOf(i))} entfernen">${recipeOf(i) ? pic(recipeOf(i), "") : ""}<span>${esc(titleOf(i))}</span>${ic("close")}</button>`).join("")}</div>` : "");
  const sel = dock.querySelector(".picked");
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
    b.querySelector(".cap").textContent = on ? "ausgewählt" : dishCount(s.recipes.length);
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
    const bar = $("#pickTabs").offsetHeight + 24;
    const top = $("#pickList").getBoundingClientRect().top;
    if (top < bar) window.scrollBy(0, top - bar);
  }
}

/* ---------- Automatische Planung ----------
   Nur mit Anmeldung und nur aus freigegebenen Gerichten (plan.auto). Jedes
   Gericht wird eine eigene Mahlzeit. Zwei Seiten mit eigener Adresse: die
   Vorschläge und die Liste der Freigaben. */
const SUGGEST_HASH = "#/plan/vorschlag", RELEASE_HASH = "#/plan/freigabe", HOME_HASH = "#/plan/vorrat";
const planPage = () => ({ [SUGGEST_HASH]: "suggest", [RELEASE_HASH]: "release", [HOME_HASH]: "home" })[location.hash] || (location.hash.startsWith(MEAL_HASH) ? "meal" : "");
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
function suggestScore(r, chosen, day) {
  const rated = allRatings(r.id), at = lastCooked(r.id), days = at ? daysAgo(at) : 0;
  let s = rated.length ? rated.reduce((a, b) => a + b) / rated.length : 2;
  s += !at ? .5 : days < 14 ? -4 : Math.min(1.5, days / 60);
  if (suggest.light) s += Math.max(-3, Math.min(.5, (700 - kcalGuess(r)) / 100));
  chosen.forEach(o => { s -= .8 * (r.tags || []).filter(t => KIND.has(t) && (o.tags || []).includes(t)).length; });
  const fresh = new Set(plan.meals.flatMap(m => m.items).map(recipeOf).concat(chosen).flatMap(o => o?.fresh || []));
  s += Math.min(1, .5 * (r.fresh || []).filter(f => fresh.has(f)).length);
  if (day !== undefined) {
    // Montag bis Freitag Schnelles, am Wochenende darf es dauern.
    const weekend = [0, 6].includes(new Date(isoDay(day) + "T00:00").getDay()), time = r.time || 45;
    s += weekend ? Math.min(1, Math.max(0, time - 40) / 40) : -Math.min(4, Math.max(0, time - 40) / 15);
    if (r.lead && leadParts(r).before > day) s -= 6;   // Vorbereitung nicht mehr zu schaffen
  }
  return s + Math.random();
}
/* Die nächsten Tage ohne Mahlzeit. Abends zählt heute nicht mehr. */
function freeDays(n) {
  const used = new Set(plan.meals.map(dayOf)), out = [];
  for (let d = new Date().getHours() < 17 ? 0 : 1; out.length < n; d++) if (!used.has(d)) out.push(d);
  return out;
}
const suggestDays = () => suggest.spread ? freeDays(suggest.meals) : [];
function suggestNext(skip, day) {
  const chosen = suggest.list.map(id => BY_ID.get(id));
  let best = null, top = -Infinity;
  released().forEach(r => {
    if (onPlan(r.id) || suggest.list.includes(r.id) || skip.has(r.id)) return;
    const s = suggestScore(r, chosen, day);
    if (s > top) { top = s; best = r.id; }
  });
  return best;
}
function fillSuggest(skip = new Set()) {
  suggest.list = suggest.list.filter(id => plan.auto[id] && !onPlan(id)).slice(0, suggest.meals);
  const days = suggestDays();
  while (suggest.list.length < suggest.meals) {
    const day = days[suggest.list.length], id = suggestNext(skip, day) || suggestNext(new Set(), day);
    if (!id) break;
    suggest.list.push(id);
  }
}
function swapSuggest(i) {
  const old = suggest.list[i], day = suggestDays()[i];
  suggest.seen.add(old);
  let id = suggestNext(suggest.seen, day);
  if (!id) { suggest.seen = new Set([old]); id = suggestNext(suggest.seen, day); }   // alle einmal gezeigt
  if (!id) { toast("Kein weiteres freigegebenes Gericht vorhanden"); return; }
  suggest.list[i] = id;
}

function renderSuggest() {
  if (!suggest) {
    const o = store.get(SUGGEST_KEY, null) || {};
    const num = (v, max, d) => Number.isInteger(v) && v >= 1 && v <= max ? v : d;
    suggest = { meals: num(o.meals, SUGGEST_MAX.meals, 3), people: num(o.people, SUGGEST_MAX.people, 2), light: !!o.light, spread: o.spread !== false, list: [], seen: new Set() };
  }
  fillSuggest();
  const { meals, people, light, spread, list } = suggest, n = released().length, days = suggestDays();
  const note = r => [r.time && `${r.time} Min.`, light && r.portion?.kcal && `ca. ${r.portion.kcal} kcal je Portion`, ratingText(r.id),
    lastCooked(r.id) && `zuletzt ${fmtAgo(lastCooked(r.id))}`, r.lead].filter(Boolean).join(" · ");
  const row = (key, label, v) => `<li class="planrow"><span>${label}</span><span class="stepper" role="group" aria-label="${label}">
    <button type="button" data-opt="${key}" data-d="-1" aria-label="${label}: weniger"${v === 1 ? " disabled" : ""}>${ic("minus")}</button><output>${v}</output>
    <button type="button" data-opt="${key}" data-d="1" aria-label="${label}: mehr"${v === SUGGEST_MAX[key] ? " disabled" : ""}>${ic("plus")}</button></span></li>`;
  $("#planBody").innerHTML = `<h1 class="title">Plan vorschlagen</h1>
    <ul class="gap16">${row("meals", "Mahlzeiten", meals)}${row("people", "Personen", people)}</ul>
    <div class="seg" role="group" aria-label="Kalorien">
      <button type="button" data-light="" aria-pressed="${!light}">Kalorien egal</button>
      <button type="button" data-light="1" aria-pressed="${light}">Eher leicht</button></div>
    <div class="seg" role="group" aria-label="Tage">
      <button type="button" data-spread="1" aria-pressed="${spread}">Auf freie Tage</button>
      <button type="button" data-spread="" aria-pressed="${!spread}">Ohne Tage</button></div>
    ${list.length ? `<section><h2 class="head">Vorschläge</h2><ul>${list.map((id, i) => {
      const r = BY_ID.get(id);
      return `<li class="row">${pic(r)}<span class="row__t">${spread ? `<span class="cap key">${dayName(days[i])}</span>` : ""}<span>${esc(r.title)}</span><span class="cap">${esc(note(r))}</span></span>
        <button type="button" class="txt" data-swap="${i}" aria-label="${esc(r.title)} tauschen">Tauschen</button></li>`;
    }).join("")}</ul><button type="button" class="txt" data-again>Neue Vorschläge</button></section>` : ""}
    ${list.length < meals ? `<p class="mut gap16">${!n ? "Gib zuerst Gerichte frei, die vorgeschlagen werden dürfen."
      : !list.length ? "Alle freigegebenen Gerichte sind schon im Plan. Gib weitere frei."
      : "Mehr freigegebene Gerichte gibt es gerade nicht. Gib weitere frei."}</p>` : ""}
    ${list.length ? `<div class="bar gap16"><p class="cap">${n === 1 ? "1 Gericht" : `${n} Gerichte`} freigegeben</p><button type="button" class="txt" data-release>Freigaben ändern</button></div>` : ""}`;
  $("#planDock").innerHTML = subDock("data-leave", "Abbrechen", list.length
    ? `<button type="button" class="cta pill grow" data-take>${list.length === 1 ? "1 Mahlzeit" : `${list.length} Mahlzeiten`} einplanen</button>`
    : `<button type="button" class="cta pill grow" data-release>Gerichte freigeben</button>`);
  measureDock();
}

const releaseList = () => RECIPES.filter(r => tabOf(r) === releaseTab).sort((a, b) => a.title.localeCompare(b.title, "de"));
function renderRelease() {
  const list = releaseList(), x = $("#planBody .filters")?.scrollLeft || 0;
  $("#planBody").innerHTML = `<h1 class="title">Gerichte freigeben</h1>
    <p class="mut gap8">Nur ausgewählte Gerichte werden automatisch vorgeschlagen. Das gilt für alle in eurem Haushalt.</p>
    <div class="glass filters">${PICK_TABS.map(([t]) => `<button type="button" data-tab="${t}" aria-pressed="${t === releaseTab}">${t}</button>`).join("")}</div>
    <button type="button" class="txt gap8" data-all></button>
    <div class="rows">${list.map(r => `<button type="button" class="row" data-free-id="${esc(r.id)}" aria-pressed="${!!plan.auto[r.id]}">
      ${pic(r)}<span class="row__t"><span>${esc(r.title)}</span><span class="cap">${[r.time && `${r.time} Min.`, ratingText(r.id)].filter(Boolean).join(" · ")}</span></span>${tick}</button>`).join("")}</div>`;
  $("#planBody .filters").scrollLeft = x;
  syncRelease();
}
function syncRelease() {
  const n = released().length;
  document.querySelectorAll("#planBody [data-free-id]").forEach(b => b.setAttribute("aria-pressed", String(!!plan.auto[b.dataset.freeId])));
  $("#planBody [data-all]").textContent = releaseList().every(r => plan.auto[r.id]) ? `Alle ${releaseTab} abwählen` : `Alle ${releaseTab} auswählen`;
  $("#planDock").innerHTML = `<button type="button" class="cta pill grow" data-leave>Fertig, ${n === 1 ? "1 Gericht" : `${n} Gerichte`} freigegeben</button>`;
  measureDock();
}

/* Vorhandene Zutaten: was nicht auf die Einkaufsliste soll. Der Weg dorthin
   führt über das Konto, auch ohne Anmeldung. */
function renderHome() {
  $("#planBody").innerHTML = `<h1 class="title">Vorhandene Zutaten</h1>
    <p class="mut gap8">Was du hier auswählst, wird nicht an Bring! gesendet.${signedIn() ? " Das gilt für alle in eurem Haushalt." : ""}</p>
    ${PANTRY.map(([group, list]) => `<section><h2 class="head">${esc(group)}</h2>
      <div class="chips gap16">${list.map(x => `<button type="button" class="chip" data-staple="${esc(x)}" aria-pressed="${!!plan.home[x]}">${ic("check", "ic--on")}${esc(x)}</button>`).join("")}</div></section>`).join("")}`;
  syncHome();
}
function syncHome() {
  const n = homeList().length;
  document.querySelectorAll("#planBody [data-staple]").forEach(b => b.setAttribute("aria-pressed", String(!!plan.home[b.dataset.staple])));
  $("#planDock").innerHTML = `<button type="button" class="cta pill grow" data-leave>Fertig, ${n === 1 ? "1 Zutat" : `${n} Zutaten`} ausgewählt</button>`;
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
    const { list, people } = suggest, days = suggestDays();
    suggest = null;
    leavePage("#/plan");
    changePlan(() => list.forEach((id, i) => plan.meals.push({ id: newId() + i, step: 0, ...(days.length ? { day: isoDay(days[i]) } : {}), items: [recipeItem(BY_ID.get(id), people)] })),
      list.length === 1 ? "1 Mahlzeit eingeplant" : `${list.length} Mahlzeiten eingeplant`);
  }
  else {
    if (d.opt) suggest[d.opt] = Math.min(SUGGEST_MAX[d.opt], Math.max(1, suggest[d.opt] + Number(d.d)));
    else if ("light" in d) { suggest.light = !!d.light; suggest.list = []; suggest.seen.clear(); }
    else if ("spread" in d) { suggest.spread = !!d.spread; suggest.list = []; suggest.seen.clear(); }
    else if ("swap" in d) swapSuggest(Number(d.swap));
    else if ("again" in d) { const old = new Set(suggest.list); suggest.list = []; fillSuggest(old); }
    else return;
    store.set(SUGGEST_KEY, { meals: suggest.meals, people: suggest.people, light: suggest.light, spread: suggest.spread });
    renderSuggest();
    if (d.opt) again(`[data-opt="${d.opt}"][data-d="${d.d}"]`);
    else if ("light" in d) again(`[data-light="${d.light}"]`);
    else if ("spread" in d) again(`[data-spread="${d.spread}"]`);
    else if ("swap" in d) again(`[data-swap="${d.swap}"]`);
  }
}

/* Meldungen und Timer rücken über die Leiste am unteren Rand. */
function measureDock() {
  const sub = state.view === "plan" && !!(draft || planPage()), root = document.documentElement.style;
  document.body.classList.toggle("sub", sub);
  if (sub) root.setProperty("--dock-h", $("#planDock").offsetHeight + 16 + "px"); else root.removeProperty("--dock-h");
}

function renderMenu() {
  if (dragging) return;
  const n = plan.meals.length;
  set("#menuCount", x => { x.textContent = n; x.hidden = n === 0; });
  if (state.view === "plan") {
    /* Gekocht, entfernt oder auf einem anderen Gerät gelöscht: zurück zum Plan. */
    if (planPage() === "meal" && !openedMeal()) { history.replaceState({}, "", "#/plan"); window.scrollTo(0, 0); }
    if (draft) renderPick();
    else if (planPage() === "meal") renderMeal(openedMeal());
    else if (planPage() === "suggest") renderSuggest();
    else if (planPage() === "release") renderRelease();
    else if (planPage() === "home") renderHome();
    else { renderPlan(); renderKontoLine(); }
  }
  measureDock();
}

set("#menuview", n => {
  n.addEventListener("click", e => draft ? pickClick(e) : ["", "meal"].includes(planPage()) ? planClick(e) : pageClick(e));
  n.addEventListener("pointerdown", e => { const g = e.target.closest("[data-grip]"); if (g && !e.button && !dragging) startDrag(e, g); });
  n.addEventListener("keydown", gripKey);
  n.addEventListener("toggle", e => { const k = e.target.dataset.disc; if (k === "past") pastOpen = e.target.open; else if (k === "unrated") unratedOpen = e.target.open; }, true);
});
window.addEventListener("resize", measureDock);
/* Nach Mitternacht stimmt "Heute" nicht mehr. */
let shownDay = isoDay(0);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || shownDay === isoDay(0)) return;
  shownDay = isoDay(0);
  if (!draft && !planPage()) renderMenu();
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
    if (!past && /^\d{4}-\d\d-\d\d$/.test(m.day) && !isNaN(new Date(m.day + "T00:00"))) o.day = m.day;
    o.items = items;
    const done = past || !Array.isArray(m.done) ? [] : items.map(i => i.id).filter(id => m.done.includes(id)).sort();
    if (done.length) o.done = done;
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
  forgetReminder().catch(() => {});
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

/* ---------- Erinnerung an die Vorbereitung ----------
   Gilt je Gerät. Gesendet wird sie vom Server (netlify/functions/erinnerung.mjs),
   auch bei geschlossener App. Der Browser meldet sich beim Push-Dienst an, die
   Adresse dazu liegt in Supabase. Ein abgemeldetes Gerät löscht der Server beim
   nächsten Versuch. */
const REMIND_KEY = "erinnerung.v1";
let remind = store.get(REMIND_KEY, null);   // { hour, endpoint, at: zuletzt eingetragen }
const canPush = () => "PushManager" in window && "serviceWorker" in navigator && "Notification" in window;
class Hint extends Error {}

async function remindOn(hour) {
  if (await Notification.requestPermission() !== "granted")
    throw new Hint("Benachrichtigungen sind für diese Seite gesperrt. Erlaube sie in den Einstellungen des Browsers.");
  const run = kontoRun, reg = await startWorker();
  if (!reg) throw new Hint("Dieser Browser kann keine Erinnerungen empfangen.");
  const key = Uint8Array.from(atob(SERVER.push.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  let sub = await reg.pushManager.getSubscription();
  // Nach einem Schlüsselwechsel gilt die alte Anmeldung nicht mehr.
  const old = sub?.options?.applicationServerKey;
  if (old && String(new Uint8Array(old)) !== String(key)) { await sub.unsubscribe(); sub = null; }
  sub = sub || await subscribe().catch(() => { throw new Hint("Der Browser hat die Anmeldung abgelehnt. Bitte später nochmal versuchen."); });
  const { endpoint, keys } = sub.toJSON();
  await call("/rest/v1/rpc/save_reminder", { method: "POST", body: { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_hour: hour } });
  if (run !== kontoRun) { await sub.unsubscribe(); return; }   // inzwischen abgemeldet
  remind = { hour, endpoint, at: isoDay(0) };
  store.set(REMIND_KEY, remind);
}
async function forgetReminder() {
  if (!remind) return;
  remind = null;
  store.set(REMIND_KEY, null);
  const reg = await startWorker();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}
/* Beim Öffnen: Browser vergeben die Adresse gelegentlich neu. Einmal am Tag neu
   eintragen, falls der Server das Gerät inzwischen gelöscht hat. */
async function checkReminder() {
  if (!remind || !SERVER.push || !canPush()) return;
  if (Notification.permission !== "granted") { remind = null; store.set(REMIND_KEY, null); return; }
  const sub = await (await startWorker())?.pushManager.getSubscription();
  if (sub?.endpoint !== remind.endpoint || remind.at !== isoDay(0)) await remindOn(remind.hour);
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => {
  if (e.data?.type !== "oeffnen" || e.data.hash !== "#/plan") return;
  if (draft || state.open || state.panel || state.menuCook || $("dialog[open]")) return;   // nichts Offenes schließen
  setView("plan");
});

/* ---------- Anzeige ---------- */
function kontoText() {
  if (!konto.session) return konto.household ? ["Anmeldung abgelaufen", "Neu anmelden"] : ["Der Plan ist nur auf diesem Gerät.", "Anmelden und teilen"];
  if (syncState) return [syncState === "offline" ? "Keine Verbindung. Änderungen werden später übertragen." : "Abgleich gerade nicht möglich. Die App versucht es weiter.", "Konto"];
  const n = (konto.members || []).length;
  return [n > 1 ? `Gemeinsamer Plan mit ${n} Personen` : "Der Plan ist auf allen deinen Geräten.", "Konto"];
}
/* Das Konto steckt hinter den drei Punkten. Nur wenn etwas nicht stimmt
   (abgelaufen, keine Verbindung), steht es zusätzlich unter dem Plan. */
function renderKontoLine() {
  $("#kontoLine")?.remove();
  if (!SERVER.url || draft || planPage() || state.view !== "plan" || !(syncState || (!konto.session && konto.household))) return;
  const [text, action] = kontoText();
  $("#planBody").insertAdjacentHTML("beforeend", `<div class="bar" id="kontoLine"><p class="cap">${esc(text)}</p><button type="button" class="txt" data-konto>${action}</button></div>`);
}

const kontoField = (label, attrs) => `<label class="field"><span class="cap">${label}</span><input ${attrs}></label>`;
function openKonto(view) {
  const d = $("#konto");
  const status = `<p class="status" role="status"></p>`;
  const opt = (k, label, cls = "") => `<button type="button" class="opt ${cls}" data-k="${k}">${label}</button>`;
  const close = opt("close", "Schließen", "opt--close"), back = opt("back", "Zurück", "opt--close");
  const head = t => `<h2 class="head" id="kontoTitle">${t}</h2>`;
  const send = t => `${status}<button class="cta pill">${t}</button></form>`;
  const home = opt("home", `Vorhandene Zutaten${homeList().length ? ` (${homeList().length})` : ""}`);
  if (!signedIn()) d.innerHTML = `<form data-form="login">${head("Anmelden")}
      <p>Mit einem Konto ist dein Plan auf allen Geräten gleich, und ihr könnt gemeinsam planen. Konten gibt es auf Einladung.</p>
      ${kontoField("E-Mail", `name="email" type="email" autocomplete="username" required value="${esc(konto.email || "")}"`)}
      ${kontoField("Passwort", `name="password" type="password" autocomplete="current-password" required`)}
      ${send("Anmelden")}${home}${close}`;
  else if (view === "join") d.innerHTML = `<form data-form="join">${head("Haushalt beitreten")}
      <p>Den Code findet die andere Person in ihrem Konto. Deine geplanten Mahlzeiten kommen zum gemeinsamen Plan dazu.</p>
      ${kontoField("Code", `name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="20"`)}
      ${send("Beitreten")}${back}`;
  else if (view === "password") d.innerHTML = `<form data-form="password">${head("Passwort ändern")}
      <input type="email" autocomplete="username" value="${esc(konto.email)}" hidden>
      ${kontoField("Neues Passwort", `name="password" type="password" autocomplete="new-password" required minlength="10"`)}
      <p class="cap gap8">Mindestens 10 Zeichen.</p>
      ${send("Speichern")}${back}`;
  else if (view === "remind") {
    const intro = `${head("Erinnerung an Vorbereitung")}<p>Dieses Gerät meldet sich an Tagen, an denen etwas vorzubereiten ist, zum Beispiel Pizzateig. Das gilt für Mahlzeiten mit Tag.</p>`;
    d.innerHTML = !canPush() ? `${intro}<p class="gap16">${/iPhone|iPad/.test(navigator.userAgent)
        ? "Auf dem iPhone geht das nur, wenn die App auf dem Home-Bildschirm liegt: in Safari auf „Teilen“ tippen, dann auf „Zum Home-Bildschirm“, und die App von dort öffnen."
        : "Dieser Browser kann keine Erinnerungen empfangen."}</p>${back}`
      : `<form data-form="remind">${intro}
        <label class="field"><span class="cap">Uhrzeit</span><select name="hour">${Array.from({ length: 17 }, (_, i) => i + 6).map(h =>
          `<option value="${h}"${h === (remind?.hour ?? 9) ? " selected" : ""}>${h} Uhr</option>`).join("")}</select></label>
        ${send(remind ? "Uhrzeit speichern" : "Einschalten")}${remind ? opt("remindoff", "Ausschalten") : ""}${back}`;
  }
  else {
    const others = (konto.members || []).filter(m => m !== konto.email);
    d.innerHTML = `${head("Konto")}<p class="mut">Angemeldet als ${esc(konto.email)}. ${others.length
        ? `Gemeinsamer Plan mit ${esc(others.join(", "))}.` : "Der Plan gehört bisher nur dir."}</p>
      ${home}${SERVER.push ? opt("remind", `Erinnerung an Vorbereitung${remind ? ` (${remind.hour} Uhr)` : ""}`) : ""}
      ${opt("copy", `<span>Code zum Beitreten kopieren<br><span class="cap">${esc((konto.code || "").replace(/(.{4})(?=.)/g, "$1 "))}</span></span>`)}
      ${opt("join", "Anderem Haushalt beitreten")}${opt("password", "Passwort ändern")}${opt("logout", "Abmelden")}${close}`;
  }
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

const KONTO_ACTIONS = {
  login: f => login(f.email.trim(), f.password).then(() => toast("Angemeldet")),
  join: async f => {
    await syncPlan();
    setHousehold(await call("/rest/v1/rpc/join_household", { method: "POST", body: { p_code: f.code } }));
    await syncPlan();
    toast("Ihr plant jetzt gemeinsam");
  },
  remind: f => remindOn(Number(f.hour)).then(() => toast("Erinnerung ist eingeschaltet")),
  password: f => call("/auth/v1/user", { method: "PUT", body: { password: f.password } }).then(() => toast("Passwort geändert")),
};
function kontoError(form, e) {
  if (e instanceof Hint) return e.message;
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
    else if (k === "join" || k === "password" || k === "remind") openKonto(k);
    else if (k === "remindoff") { forgetReminder().catch(() => {}); openKonto(); toast("Erinnerung ist ausgeschaltet"); }
    else if (k === "logout") logout();
    else if (k === "home") { d.close(); goPage(HOME_HASH); }
    else if (k === "copy") navigator.clipboard.writeText(konto.code).then(() => { const o = d.querySelector('[data-k="copy"]'); if (o) o.textContent = "Code kopiert"; }, () => {});
  });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target, kind = form.dataset.form, b = form.querySelector(".cta"), s = form.querySelector(".status");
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
    .then(setHousehold, () => {}).then(() => { renderKontoLine(); queueSync(0); return checkReminder(); }).catch(() => {});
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
  const c = el("article", "row");
  c.tabIndex = 0;
  c.setAttribute("role", "button");
  c.innerHTML = `${pic(null)}<div class="row__t"><h3 class="head">${mark(d.title)}</h3><p class="cap">${[
    d.status === "sent" ? "Entwurf" : `<span class="key">Nicht gesendet</span>`, d.time && `${d.time} Min.`,
    d.ingredients.length ? "" : d.photos?.length ? (d.photos.length === 1 ? "als Foto" : `${d.photos.length} Fotos`) : "als Text eingefügt"].filter(Boolean).join(" · ")}</p></div>`;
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
  host.innerHTML = `<h2 class="head">Eingereicht</h2><p class="cap gap8">Wartet auf Freigabe</p><div class="grid"></div>`;
  list.forEach(d => host.querySelector(".grid").append(draftCard(d)));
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
  
  const back = newStep === "code" || newStep === "choice" ? ""
    : `<button type="button" class="txt" data-act="choice">Andere Art wählen</button>`;
  const title = `
        <label class="field">
          <span class="cap">Titel</span>
          <input type="text" name="title" maxlength="120" required value="${v("title")}" placeholder="z. B. Türkische Linsensuppe">
          <small class="cap" id="dupeHint" hidden></small>
        </label>`;
  const category = `
          <label class="field">
            <span class="cap">Kategorie</span>
            <select name="category">${CATEGORIES.map(c =>
              `<option${(f.category || "Hauptspeise") === c ? " selected" : ""}>${c}</option>`).join("")}</select>
          </label>`;
  const tail = `
        <label class="field">
          <span class="cap">Quelle <em>optional, Name oder Link</em></span>
          <input type="text" name="source" maxlength="300" value="${v("source")}" placeholder="z. B. Oma, Kochbuch oder https://…">
        </label>
        <label class="field">
          <span class="cap">Anmerkung für Marcel <em>optional</em></span>
          <textarea name="note" rows="2" maxlength="1000">${v("note")}</textarea>
        </label>
        <label class="field">
          <span class="cap">Von <em>optional</em></span>
          <input type="text" name="from" maxlength="60" autocomplete="name" value="${esc(f.from ?? store.get(FROM_KEY, ""))}">
        </label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="feedback__trap">
        <div>
          <button type="submit" class="cta pill wide">Einreichen</button>
          <span class="status" id="newRecipeStatus" role="status"></span>
        </div>`;

  const steps = {
    code: `
        <p class="mut">Neue Rezepte kann einreichen, wer den Zugangscode kennt. Den bekommst du von Marcel.</p>
        <label class="field">
          <span class="cap">Zugangscode</span>
          <input type="password" name="code" required autocomplete="off" autocapitalize="off" enterkeyhint="go">
        </label>
        <div>
          <button type="submit" class="cta pill wide">Weiter</button>
          <span class="status" id="newRecipeStatus" role="status"></span>
        </div>`,
    choice: `
        <div>
          <button type="button" class="row" data-act="link"><span class="row__t"><strong>Aus dem Netz übernehmen</strong><span class="cap">Link zu einem Rezept einfügen – von einer Rezeptseite oder aus Pinterest</span></span>${ic("next")}</button>
          <button type="button" class="row" data-act="photo"><span class="row__t"><strong>Foto hochladen</strong><span class="cap">Rezept aus Kochbuch, Zeitschrift oder von einem Zettel fotografieren oder ein Bild auswählen</span></span>${ic("next")}</button>
          <button type="button" class="row" data-act="form"><span class="row__t"><strong>Selbst aufschreiben</strong><span class="cap">Zutaten und Schritte von Hand eintragen – aus dem Kochbuch, von Oma oder aus dem Kopf</span></span>${ic("next")}</button>
        </div>`,
    link: `
        <p class="mut">Füge den Link ein. Die App holt Titel, Zutaten und Schritte von der Seite, danach kannst du alles prüfen.</p>
        <label class="field">
          <span class="cap">Link</span>
          <input type="url" name="url" required inputmode="url" autocomplete="off" enterkeyhint="go" value="${v("url")}" placeholder="https://…">
        </label>
        <div>
          <button type="submit" class="cta pill wide">Rezept holen</button>
          <span class="status" id="newRecipeStatus" role="status"></span>
        </div>`,
    form: `${title}
        <div class="two">${category}
          <label class="field">
            <span class="cap">Portionen</span>
            <input type="number" name="servings" min="1" max="24" inputmode="numeric" value="${v("servings")}" placeholder="2">
          </label>
          <label class="field">
            <span class="cap">Minuten</span>
            <input type="number" name="time" min="1" max="1440" inputmode="numeric" value="${v("time")}" placeholder="30">
          </label>
        </div>
        <label class="field">
          <span class="cap">Zutaten <em>eine pro Zeile, Menge zuerst</em></span>
          <textarea name="ingredients" rows="7" required placeholder="200 g rote Linsen&#10;1 Zwiebel&#10;2 EL Tomatenmark">${v("ingredients")}</textarea>
        </label>
        <label class="field">
          <span class="cap">Zubereitung <em>ein Schritt pro Zeile</em></span>
          <textarea name="steps" rows="7" required placeholder="Zwiebel würfeln und in Öl glasig dünsten.&#10;Linsen und Brühe dazugeben, 20 Minuten köcheln.">${v("steps")}</textarea>
        </label>
        <label class="field">
          <span class="cap">Tipps <em>optional</em></span>
          <textarea name="tips" rows="2">${v("tips")}</textarea>
        </label>${tail}`,
    text: `${title}
        <div>${category}</div>
        <label class="field">
          <span class="cap">Rezepttext <em>einfach alles einfügen, Marcel sortiert es</em></span>
          <textarea name="text" rows="12" required placeholder="Zutaten und Zubereitung, so wie sie im Beitrag stehen">${v("text")}</textarea>
        </label>${tail}`,
    photo: `${title}
        <div>${category}</div>
        <div class="field">
          <span class="cap">Fotos <em>bis zu ${MAX_PHOTOS}, z. B. für eine Doppelseite</em></span>
          <div class="photos" id="photoList"></div>
          <label class="line" tabindex="0">
            <input type="file" accept="image/*" multiple id="photoInput" class="file">
            ${ic("camera")}<span id="pickLabel">Foto aufnehmen oder auswählen</span>
          </label>
        </div>${tail}`,
  };

  sheet.innerHTML = `
    <button type="button" class="glass round topl" data-act="close" aria-label="Zurück">${ic("back")}</button>
    <form class="page form" id="newRecipeForm" novalidate>
      ${newStep === "code" ? "" : `<p class="cap">Neues Rezept</p>`}
      <h1 class="title" id="sheetTitle">${TITLES[newStep]}</h1>
      ${back}
      ${newNotice ? `<p class="note">${esc(newNotice)}</p>` : ""}
      ${steps[newStep]}
    </form>`;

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
      <figure>
        <img src="${p.thumb}" alt="Foto ${i + 1}">
        <button type="button" class="glass round" data-drop="${i}" aria-label="Foto ${i + 1} entfernen">${ic("close")}</button>
      </figure>`).join("");
    host.querySelectorAll("[data-drop]").forEach(b => b.onclick = () => {
      formDraft.photos.splice(+b.dataset.drop, 1);
      renderPhotos();
    });
    form.querySelector(".line").hidden = list.length >= MAX_PHOTOS;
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
    (form.elements[missing] || form.querySelector(".line"))?.focus();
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
  const sent = d.status === "sent";
  const when = new Date(d.submittedAt).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
  const part = (title, body) => `<section><h2 class="head">${title}</h2><div class="gap8">${body}</div></section>`;
  const items = (list, n) => `<ul>${list.map((x, i) => `<li class="step">${n ? `<span class="cap step__n">${i + 1}</span>` : ""}<span>${esc(x)}</span></li>`).join("")}</ul>`;
  sheet.innerHTML = `
    <button type="button" class="glass round topl" data-act="close" aria-label="Zurück">${ic("back")}</button>
    <div class="page form">
      <p class="cap">${sent ? `Entwurf vom ${when}, wartet auf Freigabe` : "Entwurf, noch nicht gesendet"}</p>
      <h1 class="title" id="sheetTitle">${esc(d.title)}</h1>
      <p class="cap">${[esc(d.category), d.time && `${d.time} Min.`, d.servings && `${esc(d.servings)} Portionen`, d.source && `Quelle: ${esc(d.source)}`].filter(Boolean).join(" · ")}</p>
      <p class="status" id="draftStatus" role="status"></p>
      ${d.photos?.length ? part("Fotos", `<div class="photos">${d.photos.map((src, i) => `<img src="${src}" alt="Foto ${i + 1}">`).join("")}</div>`) : ""}
      ${d.text ? part("Rezepttext", `<p class="pre">${esc(d.text)}</p>`) : ""}
      ${d.ingredients.length ? part("Zutaten", items(d.ingredients)) + part("Zubereitung", items(d.steps, true)) : ""}
      ${d.tips.length ? part("Tipps", items(d.tips)) : ""}
      ${d.note ? part("Anmerkung", `<p>${esc(d.note)}</p>`) : ""}
    </div>
    <div class="dock dock--sub"><button type="button" class="glass pill${sent ? " grow" : ""}" data-act="drop">Entfernen</button>${
      sent ? "" : `<button type="button" class="cta pill grow" data-act="resend">Erneut senden</button>`}</div>`;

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
  document.querySelectorAll("[data-view]").forEach(b =>
    b.dataset.view === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  if (!skipHistory) {
    const target = view === "plan" ? "#/plan" : location.pathname + location.search;
    if (location.hash !== (view === "plan" ? "#/plan" : "")) history.pushState({ view }, "", target);
  }
  // Im Plan Eingeplantes trägt in der Liste sofort sein "geplant".
  renderMenu();
  if (view !== "plan") render();
  const back = view === "plan" && location.hash === "#/plan";
  window.scrollTo(0, back ? planTop : 0);
  if (back || view !== "plan") planTop = 0;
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
    at: state.at,
  });
}

/* Zuletzt angesehen: die letzten fünf Rezepte auf diesem Gerät, erscheinen
   beim Antippen der leeren Suche. */
const SEEN_KEY = "gesehen.v1";
const seen = () => { const l = store.get(SEEN_KEY, []); return Array.isArray(l) ? l.filter(id => BY_ID.has(id)) : []; };
function renderRecent() {
  const list = seen().map(id => BY_ID.get(id));
  set("#recent", n => {
    n.hidden = !list.length;
    n.innerHTML = !list.length ? "" : `<h2 class="head">Zuletzt angesehen</h2><div class="rows gap8">${list.map(r => `
      <button type="button" class="row" data-recent="${esc(r.id)}">${pic(r)}<span class="row__t">${esc(r.title)}</span></button>`).join("")}</div>`;
  });
}

/* servings: Portionen aus dem Essensplan, sonst die zuletzt eingestellten. */
function openRecipe(id, servings) {
  const r = RECIPES.find(x => x.id === id);
  if (!r) return;
  store.set(SEEN_KEY, [id, ...seen().filter(x => x !== id)].slice(0, 5));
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
  state.at = saved?.at;
  state.fromPlan = false;
  state.discs = new Set();
  if (state.cook) requestWakeLock();
  document.body.classList.add("locked");
  if (location.hash !== "#/r/" + id) history.pushState({ id }, "", "#/r/" + id);
  renderSheet();
  $("#sheet").scrollTop = 0;
}

function closeRecipe(pop) {
  if (!pop && (state.open || state.menuCook) && history.state?.fromMenu) { history.back(); return; }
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

/* Hinweise zur gewählten Zubereitung: Obergrenze für das Gerät,
   allgemeiner Hinweis. */
function variantNotes(v) {
  const notes = [
    v.max && state.servings > v.max && `In den Mixbehälter passen höchstens ${v.max} Portionen. Koche in mehreren Durchgängen oder wähle die andere Zubereitung.`,
    v.note,
  ].filter(Boolean);
  return notes.map(n => `<p class="note">${esc(n)}</p>`).join("");
}

/* Zutaten zum Abhaken: links die Menge, rechts der Name. */
const ingRows = (groups, factor, attr, keyOf, on) => groups.map((g, gi) => `<div class="igroup">${g.name ? `<p class="igroup__name">${esc(g.name)}</p>` : ""}${
  g.items.map((it, ii) => {
    const key = keyOf(gi, ii);
    return `<button type="button" class="ing" data-${attr}="${esc(key)}" aria-pressed="${on(key)}"><span class="ing__amt">${amountText(it.amount, factor)}</span><span>${esc(it.name)}</span></button>`;
  }).join("")}</div>`).join("");
const stepRow = (s, factor, n, attrs, on, note = "") => `<button type="button" class="step" ${attrs} aria-pressed="${on}">
  <span class="cap step__n"><span>${n}</span>${ic("check")}</span>
  <span class="step__b">${s.label ? `<span class="step__label">${esc(s.label)}</span>` : ""}${stepText(s, factor)}${note}</span></button>`;

/* Zubereitungsvarianten ("Am Vortag vorbereiten" / "Am selben Tag"):
   Zutaten bleiben gleich, nur die Schritte wechseln. Gezählt, abgehakt und
   mit Timern versehen wird immer die gewählte Variante. */
const variantOf = r => r.stepVariants ? r.stepVariants[Math.min(state.variant || 0, r.stepVariants.length - 1)] : r;
const stepGroupsOf = r => variantOf(r).stepGroups;
const factorOf = r => r.servings ? state.servings / r.servings : 1;

/* Kochmodus eines Rezepts: ein Schritt je Ansicht. */
function startCook() {
  state.cook = true;
  requestWakeLock();
  renderSheet();
  $("#sheet").scrollTop = 0;
}
function endCook() {
  state.cook = false;
  releaseWakeLock();
  if (state.fromPlan) { closeRecipe(); return; }
  renderSheet();
  $("#sheet").scrollTop = 0;
}
function renderCook(r) {
  const factor = factorOf(r);
  renderCookScreen({
    hold: state, checked: state.checkedStep,
    steps: stepGroupsOf(r).flatMap((g, gi) => g.items.map((s, ii) => ({ key: gi + ":" + ii, r, s, factor, where: g.name }))),
    tools: variantOf(r).tools, redraw: renderSheet, close: endCook,
    finish: () => { state.checkedStep.clear(); state.at = null; endCook(); },
    ingredients: () => showIngredients([{ title: `Für ${state.servings} ${state.servings === 1 ? "Portion" : "Portionen"}`,
      html: ingRows(r.ingredientGroups, factor, "ing", (a, b) => a + ":" + b, k => state.checkedIng.has(k)), set: state.checkedIng }]),
  });
}

/* Zutaten beim Kochen nachsehen und abhaken, ohne den Schritt zu verlassen. */
function showIngredients(lists) {
  const d = openPanelBox(`<h2 class="head" id="planAskTitle">Zutaten</h2>${lists.length === 1
    ? `<p class="cap">${lists[0].title}</p><div class="gap8">${lists[0].html}</div>`
    : lists.map((l, i) => disc("i" + i, l.title, l.html, l.open)).join("")}<button type="button" class="opt opt--close" data-close>Schließen</button>`);
  const click = d.onclick;
  d.onclick = e => {
    const b = e.target.closest(".ing");
    if (!b) { click(e); return; }
    const key = b.dataset.ing || b.dataset.ming, set = (lists.find(l => l.keys?.(key)) || lists[0]).set;
    set.has(key) ? set.delete(key) : set.add(key);
    b.setAttribute("aria-pressed", String(set.has(key)));
  };
}

/* Ein Schritt je Ansicht, für ein Rezept und für mehrere Gerichte.
   steps: [{ key, r, s, factor, where, dish, hint, before }], hold.at: Schlüssel
   des aktuellen Schritts. "Weiter" hakt ab, "Zurück" nimmt den Haken zurück.
   tools: Geräte, stehen auf einer eigenen Seite vor dem ersten Schritt
   (hold.at = "tools"). */
function renderCookScreen({ steps, tools, hold, checked, redraw, close, finish, ingredients }) {
  termsSeen.clear();
  const sheet = $("#sheet"), n = steps.length;
  if (tools?.length && (hold.at === "tools" || (!hold.at && !steps.some(x => checked.has(x.key))))) {
    hold.at = "tools";
    sheet.hidden = false;
    sheet.onclick = null;
    sheet.innerHTML = `
      <button type="button" class="glass round topl" data-c="close" aria-label="Kochmodus beenden">${ic("close")}</button>
      <button type="button" class="glass pill topr" data-c="ing">${ic("list")}Zutaten</button>
      <div class="page cook">
        <p class="cap">Vor dem ersten Schritt</p>
        <h1 class="title gap8" id="sheetTitle">Du brauchst</h1>
        <ul class="cook__tools">${tools.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      </div>
      <div class="dock dock--sub">
        <button type="button" class="cta pill grow" data-c="next">Zum ersten Schritt${ic("next")}</button>
      </div>`;
    sheet.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
      if (b.dataset.c === "close") close();
      else if (b.dataset.c === "ing") ingredients(steps[0]);
      else {
        hold.at = steps[0].key;
        redraw();
        sheet.scrollTop = 0;
        sheet.querySelector(`[data-c="next"]`)?.focus({ preventScroll: true });
      }
    });
    return;
  }
  let i = steps.findIndex(x => x.key === hold.at);
  if (i < 0) i = Math.max(0, steps.findIndex(x => !checked.has(x.key)));
  const x = steps[i], next = steps[i + 1], last = i === n - 1;
  hold.at = x.key;
  const times = (x.s.parts || []).filter(p => p.type === "time");
  const long = x.s.text.length > (x.dish ? 110 : 150);
  sheet.hidden = false;
  sheet.onclick = null;
  sheet.innerHTML = `
    <button type="button" class="glass round topl" data-c="close" aria-label="Kochmodus beenden">${ic("close")}</button>
    <button type="button" class="glass pill topr" data-c="ing">${ic("list")}Zutaten</button>
    <div class="page cook">
      <div class="prog" role="img" aria-label="Schritt ${i + 1} von ${n}">${n <= 16
        ? steps.map((_, k) => `<i${k <= i ? ` class="d"` : ""}></i>`).join("")
        : `<i class="d" style="flex:${i + 1}"></i>${last ? "" : `<i style="flex:${n - i - 1}"></i>`}`}</div>
      <p class="cap">Schritt ${i + 1} von ${n}${x.where ? " · " + esc(x.where) : ""}</p>
      ${x.dish ? `<div class="cook__dish">${pic(x.r)}<div><p class="head">${esc(x.r.title)}</p>${x.dish === true ? "" : `<p class="cap gap8">${esc(x.dish)}</p>`}</div></div>` : ""}
      ${x.before ? `<p class="note">${esc(x.before)}</p>` : ""}
      <div class="step">
        <span class="step__n" hidden>${i + 1}</span>
        ${x.s.label ? `<p class="head step__label gap16">${esc(x.s.label)}</p>` : ""}
        <h1 class="${long ? "head cook__long" : "title"}" id="sheetTitle">${stepText(x.s, x.factor).replace(/ role="button" tabindex="0"\s+data-seconds/g, " data-seconds").replace(/ title="Timer starten"/g, "")}</h1>
      </div>
      ${times.length ? `<div class="lines">${times.map((p, k) => `<button type="button" class="line" data-c="time" data-k="${k}">${ic("timer")}${esc(p.value)} starten</button>`).join("")}</div>` : ""}
      ${(x.hint || []).map(h => `<p class="note">${esc(h)}</p>`).join("")}
      ${next ? `<section><p class="cap">Danach${next.r !== x.r ? ": " + esc(next.r.title) : ""}</p><p class="mut gap8 cook__next">${next.s.label ? esc(next.s.label) + ": " : ""}${stepText(next.s, next.factor).replace(/<[^>]+>/g, "")}</p></section>` : ""}
    </div>
    <div class="dock dock--sub">
      <button type="button" class="glass round big" data-c="prev" aria-label="${i || !tools?.length ? "Vorheriger Schritt" : "Zurück zu den Geräten"}"${i || tools?.length ? "" : " disabled"}>${ic("back")}</button>
      <button type="button" class="cta pill grow" data-c="next">${last ? "Fertig" + ic("check") : "Weiter" + ic("next")}</button>
    </div>`;
  const go = (to, c) => {
    hold.at = steps[to].key;
    redraw();
    sheet.scrollTop = 0;
    sheet.querySelector(`[data-c="${c}"]`)?.focus({ preventScroll: true });
  };
  sheet.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
    const c = b.dataset.c;
    if (c === "close") close();
    else if (c === "ing") ingredients(x);
    else if (c === "prev" && !i) { hold.at = "tools"; redraw(); sheet.scrollTop = 0; sheet.querySelector(`[data-c="next"]`)?.focus({ preventScroll: true }); }
    else if (c === "prev") { checked.delete(steps[i - 1].key); go(i - 1, "prev"); }
    else if (c === "next") { checked.add(x.key); if (last) finish(); else go(i + 1, "next"); }
    else if (c === "time") {
      const el = sheet.querySelectorAll(".step__time")[b.dataset.k];
      startTimer(times[b.dataset.k].seconds, `${timerLabel(el, x.r)} · ${times[b.dataset.k].value}`);
    }
  });
}

function renderSheet() {
  const r = RECIPES.find(x => x.id === state.open);
  if (!r) return;
  if (state.cook) { renderCook(r); return; }
  termsSeen.clear();
  const factor = factorOf(r), sheet = $("#sheet"), variants = r.stepVariants || null;
  sheet.hidden = false;
  const vi = variants ? Math.min(state.variant || 0, variants.length - 1) : 0;
  const stepGroups = stepGroupsOf(r);
  const open = k => state.discs.has(k);
  const menus = allMenus().filter(m => m.recipes.includes(r));
  const planned = onPlan(r.id);

  /* Reihenfolge nach Wert: Bild und Name, Zutaten, Schritte. Alles Weitere
     klappt auf oder steckt hinter den drei Punkten. */
  sheet.innerHTML = `
    <button type="button" class="glass round topl" data-act="close" aria-label="Zurück">${ic("back")}</button>
    <button type="button" class="glass round topr" data-act="more" aria-label="Mehr" aria-haspopup="dialog">${ic("more")}</button>
    <div class="page recipe${r.image ? "" : " nopic"}">
      ${r.image ? `<div class="hero">${pic(r, "")}</div>` : ""}
      <header>
        <h1 class="title" id="sheetTitle">${esc(r.title)}</h1>
        <p class="cap gap8">${cardMeta(r)}${lastCooked(r.id) ? ` · zuletzt gekocht ${fmtAgo(lastCooked(r.id))}` : ""}</p>
        ${r.lead ? `<p class="lead">${ic("timer")}<span>${esc(r.lead)}</span></p>` : ""}
      </header>

      <section id="ingBlock">
        <div class="bar"><h2 class="head">Zutaten</h2>${stepper("sless", "smore", "", state.servings, r.title, 24)}</div>
        <p class="cap gap8">Für ${state.servings} ${state.servings === 1 ? "Portion" : "Portionen"}</p>
        ${(r.ingredientNotes || []).map(n => `<p class="note">${esc(n.replace(/^💡\s*/, ""))}</p>`).join("")}
        <div class="ings">${ingRows(r.ingredientGroups, factor, "ing", (a, b) => a + ":" + b, k => state.checkedIng.has(k))}</div>
      </section>

      <section id="stepBlock">
        <h2 class="head">Zubereitung</h2>
        ${variants ? `<div class="seg" role="group" aria-label="Zubereitung wählen">
          ${variants.map((v, i) => `<button type="button" data-variant="${i}" aria-pressed="${i === vi}">${esc(v.name)}</button>`).join("")}</div>${variantNotes(variants[vi])}` : ""}
        <div class="steps">${stepGroups.map((g, gi) => `<div class="sgroup">${g.name ? `<p class="sgroup__name">${esc(g.name)}</p>` : ""}${
          g.items.map((s, ii) => stepRow(s, factor, ii + 1, `data-step="${gi}:${ii}"`, state.checkedStep.has(gi + ":" + ii))).join("")}</div>`).join("")}</div>
      </section>

      <section class="more">
        ${r.tips.length ? disc("tips", "Tipps", r.tips.map(t => `<p>${esc(t)}</p>`).join(""), open("tips")) : ""}
        ${r.nutrition.length ? disc("nutri", "Nährwerte", `<table class="nutri">
            ${r.nutritionNote ? `<caption class="cap">${esc(r.nutritionNote)}</caption>` : ""}
            <tbody>${r.nutrition.map(n => `<tr><td>${esc(n.label)}</td><td>${esc(n.value)}</td></tr>`).join("")}</tbody></table>
          ${r.portion ? `<p class="mut">1 ${esc(r.portion.label)} wiegt ca. ${r.portion.grams} g und hat ca. ${r.portion.kcal} kcal.</p>` : ""}`, open("nutri")) : ""}
        ${signedIn() ? disc("own", "Bewertung und Vorschläge", `<p>Deine Bewertung</p>${rateButtons(r.id, r.title)}${otherRatings(r.id).map(([p, n]) =>
            `<p class="cap">${esc(p.split("@")[0])}: ${ratingLabel(n)}</p>`).join("")}
          <p class="gap16">In automatische Vorschläge aufnehmen</p>${autoButtons(r)}<p class="cap">Gilt für alle in eurem Haushalt</p>`, open("own")) : ""}
        ${menus.length ? disc("menus", menus.length === 1 ? `Menü: ${esc(menus[0].name)}` : "Menüs", menus.map(m => {
          const n = setPlanned(m), all = n === m.recipes.length;
          return `<div><p>${menus.length > 1 ? `${esc(m.name)}<br>` : ""}<span class="cap">${m.recipes.length} Rezepte${n ? `, ${n} geplant` : ""}</span></p>
            <div class="lines"><button type="button" class="line" data-plan-menu="${esc(m.name)}">${all ? "Menü aus dem Plan nehmen" : n ? "Rest einplanen" : "Ganzes Menü einplanen"}</button>
            <button type="button" class="line" data-cook-menu="${esc(m.name)}">Menü kochen</button></div></div>`;
        }).join(""), open("menus")) : ""}
        ${(r.related || []).length ? disc("rel", "Passt dazu", r.related.map(x => `<a class="row" style="text-decoration:none" href="#/r/${encodeURIComponent(x.id)}" data-related="${esc(x.id)}">${pic(x)}<span class="row__t">${esc(x.title)}</span></a>`).join(""), open("rel")) : ""}
        <details class="disc" id="feedback" data-disc="fb"${open("fb") ? " open" : ""}><summary>Änderung vorschlagen${ic("down")}</summary>
          <form class="disc__in" id="feedbackForm">
            <p class="mut">Fehler gefunden oder eine Idee, wie es besser wird? Geht direkt an Marcel.</p>
            <label class="field"><span class="cap">Worum geht es?</span>
              <select name="art">
                <option>Menge stimmt nicht</option>
                <option>Schritt ist unklar</option>
                <option>Zutat fehlt</option>
                <option>Tipp oder Idee</option>
                <option>Sonstiges</option>
              </select></label>
            <label class="field"><span class="cap">Dein Vorschlag</span>
              <textarea name="nachricht" rows="4" required placeholder="z. B. 300 g Nudeln sind für 2 Portionen zu viel"></textarea></label>
            <label class="field"><span class="cap">Von (optional)</span>
              <input type="text" name="von" autocomplete="name" value="${esc(store.get(FROM_KEY, ""))}"></label>
            <label class="field" id="feedbackCode" ${store.get(CODE_KEY, "") ? "hidden" : ""}><span class="cap">Zugangscode</span>
              <input type="password" name="code" autocomplete="off" autocapitalize="off"></label>
            <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="feedback__trap">
            <button type="submit" class="line">Abschicken</button>
            <p class="status" id="feedbackStatus" role="status"></p>
          </form></details>
        ${r.source ? `<p class="cap gap16">Quelle: ${esc(r.source)}</p>` : ""}
      </section>
    </div>
    <div class="dock dock--sub">
      <button type="button" class="glass pill" data-act="menu">${ic(planned ? "calcheck" : "calplus")}${planLabel(r)}</button>
      <button type="button" class="cta pill grow" data-act="cook">${ic("pot")}${state.checkedStep.size ? "Weiterkochen" : "Kochen starten"}</button>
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

  sheet.onclick = null;
  sheet.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === "close") closeRecipe();
    if (a === "cook") startCook();
    if (a === "menu") planRecipe(r, state.servings);
    if (a === "more") ask(r.title, [
      ["Zutaten an Bring! senden", null, bringLink(r)],
      ["Teilen", () => shareRecipe(r)],
      ["Änderung vorschlagen", showFeedback],
    ]);
  });
  sheet.querySelectorAll("[data-disc]").forEach(d => d.ontoggle = () =>
    d.open ? state.discs.add(d.dataset.disc) : state.discs.delete(d.dataset.disc));
  sheet.querySelectorAll("[data-sless], [data-smore]").forEach(b => b.onclick = () => {
    const more = "smore" in b.dataset, top = sheet.scrollTop;
    state.servings = Math.min(24, Math.max(1, state.servings + (more ? 1 : -1)));
    renderSheet();
    sheet.scrollTop = top;
    sheet.querySelector(more ? "[data-smore]" : "[data-sless]").focus({ preventScroll: true });
  });

  // Andere Zubereitung: Haken gehören zur alten Variante, Position bleibt.
  sheet.querySelectorAll("[data-variant]").forEach(b => b.onclick = () => {
    const i = Number(b.dataset.variant);
    if (i === vi) return;
    state.variant = i;
    state.checkedStep.clear();
    state.at = null;
    // Der Umschalter bleibt dort stehen, wo er angetippt wurde.
    const before = b.getBoundingClientRect().top;
    renderSheet();
    const now = sheet.querySelector("[data-variant]");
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
    state.at = null;   // der Kochmodus beginnt beim ersten offenen Schritt
  });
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
    cook: false,         // Übersicht zuerst: Gerichte, Portionen, Beginn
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
  const versionOf = r => {
    const vs = r.stepVariants;
    if (!vs) return r;
    const i = vs.findIndex(v => VORTAG.test(v.name) === c.ahead);
    return vs[i < 0 ? 0 : i];
  };
  // Geräte aller Gerichte. Ein Pürierstab genügt für alle, die Wahl zwischen
  // Backofen und Grill bleibt dagegen stehen: Der Grill kann belegt sein.
  const all = [...new Set(dishes.flatMap(r => versionOf(r).tools || []))];
  const tools = all.filter(t => t !== "Pürierstab oder Mixer" || !(all.includes("Pürierstab") || all.includes("Mixer")));
  const order = [...dishes].sort((a, b) =>
    (WAITS.has(b.category) - WAITS.has(a.category)) || (b.time || 0) - (a.time || 0));
  const before = [], day = [], after = [];
  order.forEach(r => {
    const gs = versionOf(r).stepGroups;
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
  return { dishes, tools, before, day, after };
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

/* Ablauf als Liste von Schritten: Vorbereiten, Kochen, nach dem Essen. */
function menuSteps(before, day, after, factor) {
  const steps = [], mixed = before.some(x => x.ahead > 1);
  const plain = (title, list) => list.forEach(({ r, g, gi, ahead }) => g.items.forEach((s, ii) => steps.push({
    key: `${r.id}|${gi}|${ii}`, r, s, factor: factor(r), dish: true, hint: [],
    where: title === "Vorbereiten" ? (ahead > 1 ? `${ahead} Tage vorher` : "Am Vortag") : title, mixed,
  })));
  plain("Vorbereiten", before);
  const { out, end, interleaved } = day.length ? scheduleDay(day) : { out: [], end: 0 };
  let prev = null, prevEnd = 0;
  out.forEach((x, i) => {
    const gap = x.at - prevEnd, w = x.st.t.wait, other = prev && prev.r !== x.r;
    const tag = other && x.resumed ? "weiter" : other && x.during ? "währenddessen" : "";
    const following = out[i + 1];
    steps.push({
      key: x.st.key, r: x.r, s: x.st.s, factor: factor(x.r), where: before.length ? "Am Essenstag" : "",
      dish: [tag, interleaved && `${fmtAt(x.at)} Std. nach dem Start`].filter(Boolean).join(" · ") || true,
      tag, at: interleaved ? fmtAt(x.at) : "",
      before: i && gap >= 10 ? `Pause, ca. ${fmtDur(gap)}` : "",
      hint: [x.note, interleaved && w >= 5 && following && `Läuft ca. ${fmtDur(w)}${
        following.r !== x.r && following.at < x.at + x.st.t.active + w ? ", inzwischen geht es woanders weiter" : ""}.`].filter(Boolean),
    });
    prev = x;
    prevEnd = x.at + x.st.t.active;
  });
  plain("Nach dem Essen", after);
  return { steps, end, interleaved };
}

/* Übersicht: Gerichte, Portionen, Zutaten. Gekocht wird danach Schritt für
   Schritt (renderCookScreen), jeder Schritt nennt sein Gericht. */
function renderMenuCook() {
  termsSeen.clear();
  const c = state.menuCook;
  const m = c && cookSource(c);
  if (!m) return;
  const sheet = $("#sheet");
  sheet.hidden = false;
  const { dishes, tools, before, day, after } = menuCookPlan(c, m);
  const portions = r => cookPortions(c, r);
  const factor = r => r.servings ? portions(r) / r.servings : 1;
  const same = sameNumber(dishes.map(portions));
  const { steps, end, interleaved } = menuSteps(before, day, after, factor);
  const ings = r => ingRows(r.ingredientGroups, factor(r), "ming", (a, b) => `${r.id}|${a}:${b}`, k => c.ing.has(k));
  const amount = r => `${portions(r)} ${portions(r) === 1 ? "Portion" : "Portionen"}`;

  if (c.cook) {
    const stop = () => { c.cook = false; releaseWakeLock(); };
    renderCookScreen({
      steps, tools, hold: c, checked: c.checked, redraw: renderMenuCook,
      close: () => { stop(); renderMenuCook(); sheet.scrollTop = 0; },
      finish: () => { stop(); c.checked.clear(); c.at = null; if (c.meal) closeRecipe(); else { renderMenuCook(); sheet.scrollTop = 0; } },
      ingredients: now => showIngredients([now.r, ...dishes.filter(r => r !== now.r)].map((r, i) => ({
        title: `<span>${esc(r.title)}<br><span class="cap">${amount(r)}</span></span>`, html: ings(r), open: !i, set: c.ing }))),
    });
    return;
  }

  const canAhead = m.recipes.some(r => (r.stepVariants || []).some(v => VORTAG.test(v.name)));
  const done = steps.filter(x => c.checked.has(x.key)).length;
  const flow = steps.map((x, i) => {
    const p = steps[i - 1];
    return (x.where && x.where !== p?.where ? `<h3 class="head" style="margin-top:24px">${esc(x.where)}</h3>` : "") +
      (x.before ? `<p class="mut pause">${esc(x.before)}</p>` : "") +
      (!p || p.r !== x.r || x.where !== p.where || x.before ? `<div class="bar gap16"><p class="sgroup__name">${esc(x.r.title)}${x.tag ? ` <span class="cap">${x.tag}</span>` : ""}</p>${x.at ? `<span class="cap">${x.at}</span>` : ""}</div>` : "") +
      stepRow(x.s, x.factor, i + 1, `data-mstep="${esc(x.key)}" data-rid="${esc(x.r.id)}"`, c.checked.has(x.key),
        x.hint.map(h => `<span class="step__hint">${esc(h)}</span>`).join(""));
  }).join("");

  sheet.innerHTML = `
    <button type="button" class="glass round topl" data-mact="close" aria-label="Zurück">${ic("back")}</button>
    <div class="page form mcook">
      <p class="cap">Zusammen kochen</p>
      <h1 class="title" id="sheetTitle">${esc(m.name)}</h1>
      <p>${end ? `Beginne ca. ${fmtDur(end)} vor dem Essen${interleaved ? ". Wartezeiten sind für die anderen Gerichte genutzt" : ""}.` : ""}</p>

      <section><h2 class="head">Gerichte</h2>
        <div class="chips" role="group" aria-label="Gerichte auswählen">
          ${m.recipes.map(r => `<button type="button" class="chip" data-mdish="${esc(r.id)}" aria-pressed="${!c.off.has(r.id)}">${ic("check", "ic--on")}${esc(r.title)}</button>`).join("")}</div>
        <div class="bar gap16"><span>${dishes.length > 1 ? "Portionen für alle" : "Portionen"}</span>${stepper("mless", "mmore", "*", same, "Alle Gerichte", MAX_PORTIONS)}</div>
        ${canAhead ? `<div class="seg" role="group" aria-label="Ablauf wählen">
          <button type="button" data-ahead="1" aria-pressed="${c.ahead}">Mit Vortag</button>
          <button type="button" data-ahead="0" aria-pressed="${!c.ahead}">Alles am selben Tag</button></div>` : ""}</section>

      <section id="ingBlock"><h2 class="head">Zutaten</h2>
        ${dishes.map(r => disc(r.id, `<span>${esc(r.title)}<br><span class="cap">${amount(r)}</span></span>`,
          `<div class="bar"><span>Portionen</span>${stepper("mless", "mmore", r.id, portions(r), r.title, MAX_PORTIONS)}</div>${ings(r)}
           <button type="button" class="txt" data-mopen="${esc(r.id)}">Ganzes Rezept öffnen</button>`, c.openIng.has(r.id))).join("")}</section>

      <section id="stepBlock"><h2 class="head">Ablauf</h2>
        ${disc("#flow", `<span>Alle ${steps.length} Schritte${done ? `<br><span class="cap">${done} erledigt</span>` : ""}</span>`, flow, c.openIng.has("#flow"))}
        ${dishes.length > 1 ? disc("#serve", "Reihenfolge beim Servieren", `<ol>${dishes.map((r, i) => `<li class="step"><span class="cap step__n">${i + 1}</span><span>${esc(r.title)}<br><span class="cap">${esc(r.category)}</span></span></li>`).join("")}</ol>`, c.openIng.has("#serve")) : ""}</section>
    </div>
    <div class="dock dock--sub"><button type="button" class="cta pill grow" data-mact="cook">${ic("pot")}${done ? "Weiterkochen" : "Kochen starten"}</button></div>`;

  const keepScroll = fn => { const top = sheet.scrollTop; fn(); renderMenuCook(); sheet.scrollTop = top; };
  sheet.querySelectorAll("[data-mact]").forEach(b => b.onclick = () => {
    const a = b.dataset.mact;
    if (a === "close") closeRecipe();
    if (a === "cook") { c.cook = true; requestWakeLock(); renderMenuCook(); sheet.scrollTop = 0; }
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
  sheet.querySelectorAll("[data-disc]").forEach(d => d.ontoggle = () =>
    d.open ? c.openIng.add(d.dataset.disc) : c.openIng.delete(d.dataset.disc));
  sheet.querySelectorAll("[data-ahead]").forEach(b => b.onclick = () => {
    const v = b.dataset.ahead === "1";
    if (v === c.ahead) return;
    const before = b.getBoundingClientRect().top;
    c.ahead = v;
    c.checked.clear();
    c.at = null;
    renderMenuCook();
    const now = sheet.querySelector("[data-ahead]");
    if (now) sheet.scrollTop += now.getBoundingClientRect().top - before;
  });
  // "Zurück" im Rezept führt dann wieder in den Menü-Ablauf.
  sheet.querySelectorAll("[data-mopen]").forEach(b => b.onclick = () => {
    openRecipe(b.dataset.mopen, portions(BY_ID.get(b.dataset.mopen)));
    history.replaceState({ id: b.dataset.mopen, fromMenu: true }, "", location.hash);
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
    c.at = null;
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
  host.innerHTML = `<span>${esc(message)}</span>${actionLabel ? `<button type="button" class="txt">${esc(actionLabel)}</button>` : ""}`;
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
const TIMER_KEY = "timer.v1";
const TIMER_KEEP = 2 * 3600e3;   // so lange bleibt ein abgelaufener Timer nach dem Neuladen sichtbar
const timers = [];
const saveTimers = () => store.set(TIMER_KEY, timers);
/* Timer überstehen das Neuladen: Beim Start und wenn ein anderer Tab etwas
   ändert, kommt der Stand aus dem Speicher. */
function loadTimers() {
  const list = store.get(TIMER_KEY, null);
  const ok = (Array.isArray(list) ? list : []).filter(t => t && [t.id, t.endsAt, t.remaining].every(Number.isFinite) &&
    typeof t.label === "string" && (t.paused || t.endsAt > Date.now() - TIMER_KEEP)).slice(-4);
  timers.splice(0, timers.length, ...ok);
  runTimers();
}
function runTimers() {
  renderTimers();
  if (timers.length && !timerTick) timerTick = setInterval(renderTimers, 500);
  if (!timers.length && timerTick) { clearInterval(timerTick); timerTick = null; releaseWakeLock(); }
}
function restoreTimers() {
  loadTimers();
  const active = timers.filter(t => !t.done && !t.paused);
  if (!active.length) return;
  requestWakeLock();
  // Das System kann den Service Worker inzwischen beendet haben. Gefragt wird hier nicht.
  if ("serviceWorker" in navigator && window.Notification?.permission === "granted") { startWorker(); active.forEach(scheduleNotification); }
}
window.addEventListener("storage", e => { if (e.key === TIMER_KEY) loadTimers(); });
// Eine neue Fassung des Service Workers kennt die laufenden Timer noch nicht.
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", () =>
  timers.filter(t => !t.done && !t.paused).forEach(scheduleNotification));
let timerTick = null;
let timersShown = "[]";
let swReady = null;

/* Benachrichtigungen laufen über einen Service Worker, weil Android den
   Notification-Konstruktor in Seiten sperrt. Die Erlaubnis wird erst beim
   ersten Timer erfragt – ein Dialog gleich beim Öffnen der App wäre aufdringlich
   und würde meistens abgelehnt. */
function startWorker() {
  if (!swReady) swReady = navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .catch(() => { swReady = null; return null; });   // beim nächsten Mal neu versuchen
  return swReady;
}
function ensureNotifications() {
  if (!("serviceWorker" in navigator)) return;
  startWorker();
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
}

function scheduleNotification(timer) {
  if (!swReady || window.Notification?.permission !== "granted") return;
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
  if (timers.length >= 4) cancelNotification(timers.shift().id);
  timers.push({
    id: Date.now() + Math.random(), label,
    endsAt: Date.now() + seconds * 1000,
    paused: false, remaining: seconds * 1000, done: false,
  });
  requestWakeLock();
  ensureNotifications();
  scheduleNotification(timers[timers.length - 1]);
  saveTimers();
  runTimers();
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
  saveTimers();
  renderTimers();
}

/* Eine Minute mehr, auch angehalten oder schon abgelaufen. */
function extendTimer(id) {
  const t = timers.find(x => x.id === id);
  if (!t) return;
  if (t.paused) t.remaining += 60e3;
  else {
    t.endsAt = Math.max(t.endsAt, Date.now()) + 60e3;
    t.done = false;
    if ("serviceWorker" in navigator) startWorker();
    scheduleNotification(t);
  }
  saveTimers();
  runTimers();
}

function stopTimer(id) {
  cancelNotification(id);
  const i = timers.findIndex(t => t.id === id);
  if (i > -1) timers.splice(i, 1);
  saveTimers();
  runTimers();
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
    if (!t.done && !t.paused && t.endsAt - Date.now() <= 0) { t.done = true; saveTimers(); alarm(); }
  });
  // Im Sekundentakt nur die Zeit ändern: Ein Tipp geht sonst ins Leere, wenn
  // der Knopf gerade neu gezeichnet wird.
  const clock = t => t.done ? "Fertig" : fmtClock((t.paused ? t.remaining : t.endsAt - Date.now()) / 1000);
  const shape = JSON.stringify(timers.map(t => [t.id, t.label, t.done, t.paused]));
  if (shape === timersShown) {
    host.querySelectorAll(".timer__time").forEach((n, i) => { n.textContent = clock(timers[i]); });
    return;
  }
  timersShown = shape;
  host.hidden = timers.length === 0;
  host.innerHTML = timers.map(t => `<div class="glass timer${t.done ? " timer--done" : ""}${t.paused ? " timer--paused" : ""}">
      <span class="timer__text"><span class="head timer__time">${clock(t)}</span><span class="timer__label">${esc(t.label)}</span></span>
      <button type="button" class="timer__more" data-longer="${t.id}" aria-label="Timer um eine Minute verlängern">+1 Min.</button>
      ${t.done ? "" : `<button type="button" class="round" data-pause="${t.id}"
        aria-label="${t.paused ? "Timer fortsetzen" : "Timer anhalten"}">${ic(t.paused ? "play" : "pause")}</button>`}
      <button type="button" class="round" data-stop="${t.id}" aria-label="Timer löschen">${ic("close")}</button>
    </div>`).join("");
  // Meldungen ("Rückgängig") rücken über die Timerleiste statt darunter.
  document.documentElement.style.setProperty("--timers-h", host.hidden ? "0px" : host.offsetHeight + 8 + "px");
  host.querySelectorAll("[data-longer]").forEach(b =>
    b.onclick = () => extendTimer(Number(b.dataset.longer)));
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
/* Die Lupe öffnet das Feld oben. Ohne Eingabe schließt es sich beim Verlassen,
   mit Eingabe bleibt es stehen. Enter schließt die Tastatur. Auf breiten
   Bildschirmen steht das Feld immer in der Leiste. */
const openSearch = on => document.body.classList.toggle("search-open", on);
set("#searchOpen", n => n.addEventListener("click", () => { renderRecent(); openSearch(true); $("#search").focus(); window.scrollTo(0, 0); }));
$("#search").addEventListener("focus", e => {
  if (!document.body.classList.contains("search-open")) {
    renderRecent();
    if (!e.target.value.trim() && !$("#recent").hidden) window.scrollTo(0, 0);
  }
  openSearch(true);
});
set("#recent", n => {
  n.addEventListener("mousedown", e => e.preventDefault());   // sonst schließt die Suche vor dem Klick
  n.addEventListener("click", e => {
    const b = e.target.closest("[data-recent]");
    if (b) { $("#search").blur(); openRecipe(b.dataset.recent); }
  });
});
$("#search").addEventListener("blur", e => { if (!e.target.value.trim()) openSearch(false); });
$("#search").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); setQuery(e.target.value); e.target.blur(); }
  if (e.key === "Escape") { e.stopPropagation(); clearTimeout(searchTimer); e.target.value = ""; setQuery(""); e.target.blur(); }
});
set("#searchClear", n => {
  n.addEventListener("mousedown", e => e.preventDefault());   // das Feld behält den Fokus
  n.addEventListener("click", () => {
    const input = $("#search"), had = !!input.value;
    clearTimeout(searchTimer);
    input.value = "";
    setQuery("");
    if (had) input.focus(); else { input.blur(); openSearch(false); }
  });
});
$("#sort").addEventListener("change", e => { state.sort = e.target.value; render(); });
$("#timeRange").addEventListener("input", e => { state.maxTime = +e.target.value; render(); });
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.view === state.view) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  setView(b.dataset.view);
}));
set("#planAdd", n => n.addEventListener("click", () => openPick()));
set("#moreBtn", n => n.addEventListener("click", () => state.view === "plan" ? planMore() : listMore()));

const filterBox = $("#filter");
set("#filterToggle", n => n.addEventListener("click", () => { filterBox.showModal(); filterBox.scrollTop = 0; }));
set("#railDone", n => n.addEventListener("click", () => { filterBox.close(); window.scrollTo(0, 0); }));
filterBox?.addEventListener("click", e => {
  const b = filterBox.getBoundingClientRect();
  if (e.target === filterBox && (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right)) filterBox.close();
});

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
  // Kochmodus am Computer: mit den Pfeiltasten blättern.
  if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !$("dialog[open]")) $(`#sheet [data-c="${e.key === "ArrowRight" ? "next" : "prev"}"]`)?.click();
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
  const gone = (location.hash === PICK_HASH && !draft) || (["suggest", "release"].includes(planPage()) && !signedIn()) ||
    (/^#\/k\//.test(location.hash) && !plan.meals.some(m => location.hash === "#/k/" + m.id));
  if (gone) history.replaceState({}, "", "#/plan");
  return /^#\/(plan|k\/)/.test(location.hash) ? "plan" : "list";
}

window.addEventListener("popstate", () => {
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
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
function clearFilters() {
  state.cat = null; state.maxTime = 120; state.sort = "title";
  state.tags.clear();
  set("#timeRange", n => { n.value = 120; });
  set("#sort", n => { n.value = "title"; });
}
function resetFilters() {
  clearFilters();
  state.q = ""; state.terms = []; state.not = []; state.typed = {};
  set("#search", n => { n.value = ""; });
}

set("#resetBtn", n => n.addEventListener("click", () => { clearFilters(); render(); }));

resetFilters();
render();
renderMenu();
setView(viewFromHash(), true);
if (!takeShared()) openFromHash();
restoreTimers();

})();
