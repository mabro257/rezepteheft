#!/usr/bin/env python3
"""
Liest alle Markdown-Rezepte aus ./recipes und schreibt data/recipes.js
(window.RECIPES = [...]), das vom Frontend ohne Server geladen werden kann.

Aufruf:  python3 build.py
"""
import hashlib
import json
import os
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "recipes"
OUT = ROOT / "public" / "data" / "recipes.js"

FRACTIONS = {
    "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75,
    "⅕": 0.2, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
}
FRAC_CLASS = "".join(FRACTIONS)
NUM = r"(?:\d+(?:[.,]\d+)?[" + FRAC_CLASS + r"]?|[" + FRAC_CLASS + r"])"
AMOUNT_RE = re.compile(
    r"^\s*(?P<prefix>[^\d~" + FRAC_CLASS + r"]*?)\s*"
    r"~?(?P<a>" + NUM + r")"
    r"(?:\s*[–\-]\s*~?(?P<b>" + NUM + r"))?"
    r"\s*(?P<rest>.*)$"
)
SECTION_KEYS = {
    "zutaten": "ingredients",
    "zubereitung": "steps",
    "tipps": "tips",
    "nährwerte": "nutrition",
}


SLASH_FRACTION = re.compile(r"(?<![\d/,.])(\d{1,2})/(\d{1,2})(?![\d/])")


def normalize_fractions(text):
    """'1/2 TL' meint einen halben Teelöffel, keinen Bereich von 1 bis 2.
    Der Schrägstrich wird deshalb vor dem Parsen in einen Dezimalwert übersetzt."""
    def repl(m):
        num, den = int(m.group(1)), int(m.group(2))
        if den == 0 or num >= den:
            return m.group(0)
        value = num / den
        return f"{value:.3f}".rstrip("0").rstrip(".").replace(".", ",")
    return SLASH_FRACTION.sub(repl, text)


def to_num(tok):
    """'2' -> 2.0 | '½' -> 0.5 | '1½' -> 1.5 | '1,5' -> 1.5"""
    whole = 0.0
    if tok and tok[-1] in FRACTIONS:
        whole = FRACTIONS[tok[-1]]
        tok = tok[:-1]
    if not tok:
        return whole
    return float(tok.replace(",", ".")) + whole


def slugify(text):
    text = text.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss"),
                 ("ı", "i"), ("ş", "s"), ("ç", "c"), ("ğ", "g")):
        text = text.replace(a, b)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def strip_md(text):
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    return text.strip()


def parse_amount(raw):
    """'2 mittelgroße (~600 g)' -> qty 2, unit 'mittelgroße', note '(~600 g)'"""
    raw = strip_md(raw)
    parsed = normalize_fractions(raw)
    out = {"raw": raw, "prefix": "", "qty": None, "qtyTo": None, "unit": "", "note": ""}
    m = AMOUNT_RE.match(parsed)
    if not m:
        out["unit"] = raw
        return out
    out["prefix"] = m.group("prefix").strip()
    out["qty"] = to_num(m.group("a"))
    if m.group("b"):
        out["qtyTo"] = to_num(m.group("b"))
    rest = m.group("rest").strip()
    note = ""
    pm = re.search(r"\(.*\)$", rest)
    if pm:
        note = pm.group(0)
        rest = rest[: pm.start()].strip()
    out["unit"] = rest
    out["note"] = note
    return out


def split_sections(body):
    sections, current, buf = {}, None, []
    for line in body.splitlines():
        if line.startswith("## "):
            if current:
                sections[current] = buf
            head = strip_md(re.sub(r"[^\w\säöüßÄÖÜ()/,%\.-]", "", line[3:]).strip())
            key = None
            for needle, name in SECTION_KEYS.items():
                if needle in head.lower():
                    key = name
            # Mehrere Zubereitungen in einem Rezept ("## 👨‍🍳 Zubereitung: Am
            # Vortag vorbereiten", "## 👨‍🍳 Zubereitung: Am selben Tag") sind
            # Varianten. Jede bekommt einen eigenen Abschnitt, die Reihenfolge
            # merkt sich "_variants" – die erste ist die Standardansicht.
            if key == "steps":
                name = re.sub(r"(?i)^.*?zubereitung\s*", "", head).strip(" -–()")
                if name:
                    key = f"steps::{len(sections.get('_variants', []))}"
                    sections.setdefault("_variants", []).append((name, key))
            current = key or slugify(head)
            sections[current] = []
            sections.setdefault("_captions", {})
            cap = re.search(r"\((.+)\)", head)
            sections["_captions"][current] = cap.group(1) if cap else ""
            buf = []
        elif current:
            buf.append(line)
    if current:
        sections[current] = buf
    return sections


def is_table_row(line):
    return line.strip().startswith("|")


def table_cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


# "Immer im Haus": Zutaten, die man in der App von der Einkaufsliste nehmen kann.
# Name in der App und Muster für den ganzen Zutatennamen (ohne Klammern und
# alles nach einem Komma). Frische Kräuter gehören nicht dazu.
PANTRY = [
    ("Gewürze", [
        ("Salz", r"(feines )?(meer)?salz"),
        ("Pfeffer", r"(schwarzer )?pfeffer"),
        ("Paprikapulver", r"((geräuchertes|edelsüßes) )?paprikapulver.*|paprika edelsüß"),
        ("Kreuzkümmel", r"kreuzkümmel|cumin"),
        ("Chiliflocken", r"chiliflocken"),
        ("Chilipulver", r"chilipulver"),
        ("Cayennepfeffer", r"cayennepfeffer"),
        ("Kurkuma", r"kurkuma"),
        ("Currypulver", r"currypulver"),
        ("Muskat", r"muskat(nuss)?"),
        ("Zimt", r"zimt"),
        ("Knoblauchpulver", r"knoblauchpulver"),
        ("Getrocknete Kräuter", r"(getrockneter )?oregano|getrockneter (thymian|rosmarin)|italienische kräuter|kräuter der provence|majoran"),
    ]),
    ("Öl, Essig und Soßen", [
        ("Olivenöl", r"olivenöl( oder .*)?"),
        ("Öl zum Braten", r"öl|(raps|sonnenblumen|pflanzen)öl"),
        ("Sesamöl", r"sesamöl"),
        ("Chiliöl", r"(crispy )?chili-?öl"),
        ("Apfelessig", r"(apfel)?essig"),
        ("Reisessig", r"reisessig"),
        ("Balsamico", r"balsamico"),
        ("Sojasauce", r"sojasauce"),
        ("Senf", r"(mittelscharfer )?senf"),
        ("Sriracha", r"sriracha( sauce)?"),
        ("Tahini", r"tahini?"),
        ("Mayonnaise", r"mayo|(fettarme )?mayonnaise"),
        ("Ketchup", r"ketchup"),
    ]),
    ("Backen und Süßen", [
        ("Mehl", r"(weizen)?mehl( type 405)?"),
        ("Dinkelmehl", r"dinkelmehl"),
        ("Speisestärke", r"speisestärke"),
        ("Backpulver", r"backpulver"),
        ("Zucker", r"zucker"),
        ("Brauner Zucker", r"brauner zucker|rohrzucker"),
        ("Honig", r"honig"),
        ("Ahornsirup", r"ahornsirup"),
        ("Agavendicksaft", r"agavendicksaft"),
        ("Haferflocken", r"haferflocken"),
    ]),
    ("Weitere Vorräte", [
        ("Gemüsebrühe", r"(heiße )?gemüsebrühe|gemüsebrühe?pulver"),
        ("Tomatenmark", r"tomatenmark"),
        ("Knoblauch", r"knoblauch(zehen?)?"),
        ("Zwiebeln", r"zwiebeln?"),
        ("Rote Zwiebeln", r"rote zwiebeln?"),
        ("Kichererbsen", r"kichererbsen"),
        ("Kokosmilch", r"kokosmilch"),
        ("Sesam", r"sesam"),
        ("Erdnussmus", r"erdnuss(mus|butter)"),
        ("Basmatireis", r"basmatireis"),
        ("Butter", r"butter"),
        ("Milch", r"milch"),
        ("Eier", r"eier|ei"),
        ("Parmesan", r"parmesan"),
    ]),
]


def pantry_of(name):
    """Namen aus PANTRY. "Salz und Pfeffer" sind zwei; was nur zum Teil bekannt
    ist, bleibt ganz auf der Einkaufsliste."""
    name = re.sub(r"\s*\([^)]*\)", "", name).split(",")[0].strip().lower()
    known = [(label, pattern) for _, entries in PANTRY for label, pattern in entries]
    found = []
    for part in [name] if " oder " in name else re.split(r" und | & ", name):
        label = next((l for l, p in known if re.fullmatch(p, part)), None)
        if not label:
            return []
        found.append(label)
    return found


def parts_of(item):
    """"Salz, Pfeffer, Chili" ohne Menge sind drei Zutaten. Zubereitungen wie
    "Feta, gewürfelt" beginnen klein und bleiben eine."""
    a = item["amount"]
    if a["qty"] is not None or a["unit"] not in NO_QUANTITY or "(" in item["name"]:
        return []
    names = re.split(r",\s*|\s+und\s+", item["name"])
    if len(names) < 2 or not all(n[:1].isupper() for n in names[1:]):
        return []
    parts = []
    for n in names:
        part = {"name": re.sub(r"^Prise\s+", "", n).strip()}
        home = pantry_of(part["name"])
        if home:
            part["home"] = home
        parts.append(part)
    return parts


def parse_ingredients(lines):
    groups, notes, current = [], [], None

    def ensure(name=""):
        nonlocal current
        if current is None or (name and current["name"] != name):
            current = {"name": name, "items": []}
            groups.append(current)
        return current

    for line in lines:
        s = line.strip()
        if not s:
            continue
        if is_table_row(s):
            cells = table_cells(s)
            if set("".join(cells)) <= set("-: "):
                continue
            if len(cells) < 2:
                continue
            left, right = cells[0], cells[1]
            if left.lower() in ("menge", "nährwert") or right.lower() in ("zutat", "menge"):
                continue
            if right == "" and left.startswith("**"):
                current = None
                ensure(strip_md(left).rstrip(":"))
                continue
            ensure()
            item = {"amount": parse_amount(left), "name": strip_md(right)}
            home = pantry_of(item["name"])
            if home:
                item["home"] = home
            parts = parts_of(item)
            if parts:
                item.pop("home", None)
                item["parts"] = parts
            current["items"].append(item)
        elif s.startswith(">"):
            note = strip_md(s.lstrip("> ").strip())
            if note:
                notes.append(note)
        elif s.startswith("**"):
            m = re.match(r"^\*\*(.+?):?\*\*:?\s*(.*)$", s)
            if m and m.group(2).strip():
                notes.append(f"{m.group(1).rstrip(':')}: {strip_md(m.group(2))}")
            else:
                current = None
                ensure(strip_md(s).rstrip(":"))
    return [g for g in groups if g["items"]], notes


def parse_steps(lines):
    groups, current = [], None

    def ensure(name=""):
        nonlocal current
        if current is None:
            current = {"name": name, "items": []}
            groups.append(current)
        return current

    for line in lines:
        s = line.strip()
        if not s:
            continue
        m = re.match(r"^\d+\.\s+(.*)$", s)
        if m:
            text = m.group(1)
            label = ""
            lm = re.match(r"^\*\*(.+?):?\*\*:?\s*(.*)$", text)
            if lm and lm.group(2):
                label, text = lm.group(1).rstrip(":"), lm.group(2)
            ensure()["items"].append({"label": label, "text": strip_md(text)})
        elif re.match(r"^\*\*.+\*\*:?$", s):
            current = None
            ensure(strip_md(s).rstrip(":"))
    return [g for g in groups if g["items"]]


# Geräte für den Kochmodus ("Du brauchst", vor dem ersten Schritt), erkannt am
# Text der Schritte. Was dort nicht steht, ergänzt die Kopfzeile "Geräte:".
TOOLS = [(name, re.compile(r"(?<!\w)(?:" + pattern + ")")) for name, pattern in [
    ("Monsieur Cuisine", r"Monsieur Cuisine"),
    ("Backofen", r"(?:Back)?[Oo]fen(?:gitter)?\b(?!fest)|Ober-/Unterhitze|Ober- und Unterhitze|Heißluft\b|Umluft\b"),
    ("Grill", r"(?:Gas|Plancha-)?[Gg]rills?\b|Grillrost|Grillplatte|Plancha\b"),
    ("Heißluftfritteuse", r"Heißluftfritteuse|Airfryer"),
    ("Backblech", r"(?:Back)?[Bb]lech(?:e|en|s)?\b"),
    ("Backpapier", r"Backpapier"),
    ("Auflaufform", r"Auflaufform|ofenfeste\w* Form"),
    ("Brotbackform", r"Brotbackform|Kastenform"),
    ("Pfanne", r"(?:\w+)?[Pp]fannen?\b|Pfanneninhalt"),
    ("Topf", r"(?:Suppen|Koch)?[Tt](?:opf|öpfen?)\b"),
    ("Wok", r"Wok\b"),
    ("Pürierstab", r"Pürierstab|Stabmixer"),
    ("Mixer", r"(?:Stand)?[Mm]ixer\b"),
    ("Zerkleinerer", r"Zerkleinerer"),
    ("Handrührgerät", r"Handrührgerät|Handmixer|steif schlagen|steifschlagen"),
    ("Küchenmaschine", r"Küchenmaschine|Knetmaschine|Knethaken"),
    ("Nudelmaschine", r"Nudelmaschine"),
    ("Ravioliform", r"Ravioliform"),
    ("Nudelholz", r"Nudelholz|Teigrolle"),
    ("Waffeleisen", r"Waffeleisen"),
    ("Pizzastein", r"Pizzastein"),
    ("Räucherbox", r"Räucherbox"),
    ("Schraubglas", r"Schraubglas"),
    ("Gemüsehobel", r"[Hh]obel(?:n|t)?\b"),
    ("Reibe", r"Reibe\b|raspeln"),
    ("Sieb", r"Sieb\b"),
    ("Küchentuch", r"Küchentuch|(?:sauberes|sauberen|feuchten|feuchtes) Tuch"),
    ("Spieße", r"(?:Holz|Grill|Metall)?[Ss]pieße\b"),
]]


def find_tools(name, step_groups, manual=""):
    """Geräte einer Zubereitung in der Reihenfolge der Schritte.

    "Geräte: + Topf" ergänzt die erkannten, "Geräte: Pfanne oder Grill" ersetzt
    sie. Sätze mit "Alternativ …" zählen nicht."""
    extra = [t.strip() for t in manual.lstrip("+ ").split(",") if t.strip()]
    if extra and not manual.startswith("+"):
        return extra
    found = []
    for text in [name] + [s["text"] for g in step_groups for s in g["items"]]:
        text = " ".join(x for x in re.split(r"(?<=[.!?])\s+", text) if not x.startswith("Alternativ"))
        text = text.replace("(per Hand oder Küchenmaschine)", "")
        hits = sorted((m.start(), m.end(), n) for n, p in TOOLS for m in p.finditer(text))
        prev = None
        for a, b, n in hits:
            if prev and prev[2] != n and re.fullmatch(r"\s+oder\s+(?:\w+\s+){0,3}", text[prev[1]:a]):
                found[-1] += " oder " + n
            else:
                found.append(n)
            prev = (a, b, n)
        if re.search(r"(?<!\w)pürieren", text):
            found.append("Pürierstab oder Mixer")
        if re.search(r"[Aa]usrollen", text) and "Nudelmaschine" not in text:
            found.append("Nudelholz")
    found = list(dict.fromkeys(found + extra))
    # "Grill oder Pfanne" entfällt, wenn die Pfanne ohnehin gebraucht wird.
    return [t for t in found if " oder " not in t or not set(t.split(" oder ")) & set(found)]


def variant_info(lines):
    """Zusatzzeilen vor den Schritten einer Variante:
    'Höchstens: 4' (Portionen auf einmal), 'Hinweis: …' und 'Link: https://…'
    zum geführten Rezept. Nur Adressen von monsieur-cuisine.com werden verlinkt."""
    info = {}
    for line in lines:
        s = line.strip()
        if re.match(r"^\d+\.\s", s):
            break
        m = re.match(r"^(Höchstens|Hinweis|Link):\s*(.+)$", s)
        if not m:
            continue
        if m[1] == "Höchstens":
            info["max"] = int(re.sub(r"\D", "", m[2]) or 0)
        elif m[1] == "Hinweis":
            info["note"] = strip_md(m[2])
        elif re.fullmatch(r"https://www\.monsieur-cuisine\.com/[\w/.?=&%-]+", m[2]):
            info["link"] = m[2]
        else:
            print(f"  ! Link nicht übernommen (nur www.monsieur-cuisine.com): {m[2]}")
    return info


def parse_tips(lines):
    return [strip_md(l.strip()[2:]) for l in lines if l.strip().startswith(("- ", "* "))]


def parse_nutrition(lines):
    rows = []
    for line in lines:
        s = line.strip()
        if not is_table_row(s):
            continue
        cells = table_cells(s)
        if len(cells) < 2 or set("".join(cells)) <= set("-: "):
            continue
        if cells[0].lower() in ("", "nährwert") and cells[1].lower() in ("wert", "menge"):
            continue
        rows.append({"label": strip_md(cells[0]), "value": strip_md(cells[1])})
    return rows


# ------------------------------------------------- Nährwerte aus den Zutaten
# Alle Nährwerte werden aus der Zutatenliste berechnet, damit sie zu den Mengen
# passen und untereinander vergleichbar sind. naehrwerte.txt liefert Werte und
# Gewichte je Zutat, naehrwerte_rezepte.json, was nicht in der Zutatenliste
# steht (Kochwasser, Garverlust). Die Tabelle in der Rezeptdatei gilt nur noch,
# wenn eine Zutat unbekannt ist – validate() meldet das.
UNIT_GRAMS = {"g": 1, "kg": 1000, "ml": 1, "l": 1000, "EL": 15, "TL": 5, "Prise": 0.3,
              "Prisen": 0.3, "Spritzer": 3, "Handvoll": 15, "Bund": 30}
PIECE_UNITS = {"", "Stk.", "Stück", "große", "mittelgroße"}
OPEN_AMOUNT = {"nach Bedarf", "etwas", "optional", "nach Belieben", "nach Geschmack"}


def load_foods():
    foods = []
    for line in (ROOT / "naehrwerte.txt").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        pattern, values, grams = line.rsplit(" |", 2)
        foods.append((re.compile(pattern.strip(), re.I), [float(v) for v in values.split()],
                      {k: float(v) for k, v in (g.split("=") for g in grams.split())}))
    return foods


FOODS = load_foods()
RECIPE_FACTS = json.loads((ROOT / "naehrwerte_rezepte.json").read_text(encoding="utf-8"))


def food_of(name):
    return next((f for f in FOODS if f[0].search(name)), None)


def grams_of(item, food, servings):
    """Gramm einer Zutat im ganzen Rezept oder None, wenn das Gewicht fehlt."""
    a, grams = item["amount"], food[2]
    unit = re.sub(r"^gute[rn]?\s+", "", a["unit"])
    if a["qty"] is None:
        if unit not in OPEN_AMOUNT:
            return None
        if "?" not in grams and food[1][0] > 100:
            return None
        return grams.get("?", 0) * servings
    qty = (a["qty"] + (a["qtyTo"] or a["qty"])) / 2
    if unit in ("g", "kg"):
        return qty * UNIT_GRAMS[unit]
    # "2 mittelgroße (~600 g)" und "Paprika (ca. 400 g)" nennen das Gesamtgewicht.
    # Bei Dosen zählt das Abtropfgewicht aus der Tabelle.
    if unit != "Dose":
        m = re.search(r"\([^)]*?(\d+)(?:\s*[–-]\s*(\d+))?\s*g\b", a["note"] + " " + item["name"])
        if m:
            return (int(m.group(1)) + int(m.group(2) or m.group(1))) / 2
    else:
        m = re.search(r"\((\d+)\s*g(?:\s+Abtropfgewicht)?\)", a["note"])
        if m:
            return qty * int(m.group(1))
    key = unit.split()[0] if unit else "#"
    each = grams.get(key, UNIT_GRAMS.get(key))
    if each is None and (unit in PIECE_UNITS):
        each = grams.get("#")
    return None if each is None else qty * each


def compute_nutrition(recipe):
    """Setzt nutrition, kcal (je 100 g) und portion aus den Zutaten."""
    facts = RECIPE_FACTS.get(recipe["id"], {})
    servings = recipe["servings"] or 1
    fixed = facts.get("mengen", {})
    total, weight, unknown = [0.0] * 5, facts.get("wasser", 0), []
    items = [(it["name"], it) for g in recipe["ingredientGroups"] for it in g["items"]]
    items += [(name, None) for name in facts.get("extra", {})]
    recipe["_grams"] = []
    for name, item in items:
        food = food_of(name)
        grams = (None if not food else facts["extra"][name] if item is None
                 else fixed[name] if name in fixed else grams_of(item, food, servings))
        if grams is None:
            unknown.append(name)
            continue
        weight += grams
        total = [t + v * grams / 100 for t, v in zip(total, food[1])]
        recipe["_grams"].append((name, grams, food[1][0] * grams / 100))
    note = recipe["nutritionNote"]
    if unknown or not weight:
        recipe["_unknownFood"] = unknown
        return
    ready = weight * (1 - facts.get("verlust", 0.1))
    per = [v * 100 / ready for v in total]

    def grams_text(v):
        text = f"{v:.1f}".replace(".", ",") if v < 9.95 else str(round(v))
        return text + " g"

    recipe["kcal"] = round(per[0] / 5) * 5
    recipe["nutrition"] = [{"label": "Kalorien", "value": f"{recipe['kcal']} kcal"}] + [
        {"label": label, "value": grams_text(v)}
        for label, v in zip(("Kohlenhydrate", "Protein", "Fett", "Ballaststoffe"), per[1:])]
    recipe["portion"] = {"label": facts.get("einheit", "Portion"),
                         "grams": round(ready / servings / 5) * 5,
                         "kcal": round(total[0] / servings / 10) * 10}
    # Zusätze wie "inkl. Reis" oder "ohne Brot" gehören weiter dazu.
    extra = re.search(r"\b(?:(?:inkl\.|ohne)\s[^,]+|roh\b)", note)
    extra = facts.get("zusatz", extra.group(0).strip() if extra else "")
    recipe["nutritionNote"] = ", ".join(x for x in ("pro 100 g", extra, "aus den Zutaten berechnet") if x)


# Mengenangaben ohne Zahl – gewollt, keine Fehler
NO_QUANTITY = ("nach Bedarf", "nach Geschmack", "nach Belieben", "etwas", "optional", "")

KNOWN_CATEGORIES = {"Hauptspeise", "Vorspeise", "Beilage", "Backen", "Snack", "Dessert", "Zutat"}
# "Gesundheitswert" (Gesund / Ausgewogen / Genussrezept) wurde auf Wunsch
# entfernt. Steht die Zeile noch in einer Datei, wird sie ignoriert; neue
# Rezepte bekommen sie nicht mehr.


def validate(r):
    """Gibt eine Liste von Warnungen zurück – nichts davon bricht den Build ab."""
    w = []
    if not r["time"]:
        w.append("Zubereitungszeit fehlt oder ist 0 – Rezept fällt aus dem Zeitfilter")
    if not r["servings"]:
        w.append("Portionen fehlen – Portionsrechner startet bei 1")
    if r["category"] not in KNOWN_CATEGORIES:
        w.append(f"Kategorie '{r['category']}' ist neu – Farbe in ACCENTS (assets/app.js) ergänzen")
    if not r["ingredientCount"]:
        w.append("keine Zutaten erkannt – Tabellenform '| Menge | Zutat |' prüfen")
    if not r["stepGroups"]:
        w.append("keine Zubereitungsschritte erkannt – nummerierte Liste '1. ...' prüfen")
    for name in r.pop("_unknownFood", []):
        w.append(f"Nährwerte nicht berechnet: '{name}' oder seine Einheit fehlt in naehrwerte.txt")
    for g in r["ingredientGroups"]:
        for it in g["items"]:
            a = it["amount"]
            if a["qty"] is None and a["unit"] not in NO_QUANTITY:
                w.append(f"Menge '{a['raw']}' bei '{it['name']}' nicht als Zahl lesbar – skaliert nicht mit")
    return w


# --------------------------------------------------------------- Mengen im Text
# Einheiten, die eine Zutatenmenge bezeichnen und deshalb mitskaliert werden.
# Zeit-, Temperatur- und Maßangaben (Minuten, °C, cm, Stufe) fehlen hier bewusst.
UNIT_RE = (r"g|kg|ml|l|EL|TL|Prisen?|Zehen?|Kugeln?|Dosen?|Bund|Handvoll|"
           r"Tassen?|Päckchen|Stängel|Blätter|Blatt")
INLINE_RE = re.compile(
    r"(?<![\w,.])(?P<a>\d+(?:[.,]\d+)?|[" + FRAC_CLASS + r"])"
    r"(?:\s*[–-]\s*(?P<b>\d+(?:[.,]\d+)?|[" + FRAC_CLASS + r"]))?"
    r"\s*(?P<unit>" + UNIT_RE + r")(?![\wäöüÄÖÜ])"
)
TOKEN_STOP = {
    "nach", "bedarf", "geschmack", "frisch", "frische", "frischer", "frisches",
    "gehackt", "gehackte", "gehackter", "gerieben", "geriebene", "geriebener",
    "fein", "feine", "feines", "grob", "grobe", "optional", "etwas", "zum", "zur",
    "oder", "und", "aus", "dem", "der", "die", "das", "mit", "ohne", "pro",
    "gross", "grosse", "klein", "kleine", "mittelgross", "reife", "reifer",
    "abgetropft", "gemahlen", "gemahlener", "bunt", "bunte",
}


def word_tokens(name, min_len=4):
    """Suchbegriffe für eine Zutat – nur das Grundwort, nicht die Beschreibung.

    'Kaltes Leitungswasser'  -> {'leitungswasser'}
    'Crispy Chili-Öl'        -> {'chiliöl'}      ('Crispy' beschreibt nur)
    'Paprika edelsüß'        -> {'paprika'}      (nachgestelltes Adjektiv, klein)

    Regel: das letzte Wort ist das Grundwort. Ist es kleingeschrieben, ist es ein
    nachgestelltes Adjektiv und das Wort davor trägt die Bedeutung. Ohne diese
    Unterscheidung landet in 'Crispy Reis als Basis' die Menge des Chili-Öls."""
    base = re.sub(r"\(.*?\)", " ", name).strip()
    words = re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", base)
    words = [w for w in words if w.lower() not in TOKEN_STOP]
    while len(words) > 1 and words[-1][:1].islower():
        words.pop()
    head = words[-1].lower().replace("-", "") if words else ""
    return {head} if len(head) >= min_len else set()


def mention_tokens(name):
    """Grundwörter einer Zutat, nur zum Hervorheben im Fließtext.

    Anders als word_tokens zerlegt das Sammelzeilen ('Salz, Pfeffer, Chili'
    -> salz, pfeffer, chili) und behält kurze Wörter wie 'Öl' oder 'Ei'. Für
    das Einsetzen von Mengen taugt das nicht – dort bliebe offen, zu welchem
    Teil der Zeile die Menge gehört."""
    base = re.sub(r"\(.*?\)", " ", name)
    parts = re.split(r",|/|&|\bund\b|\boder\b", base)
    # 'Brötchenteig aus der Dose', 'Ciabatta zum Servieren': Gemeint ist das Wort davor.
    parts = [re.sub(r"(?<=\w)\s+(?:aus|zum|für|nach|als)\b.*", "", p) for p in parts]
    found = {t for p in parts for t in word_tokens(p, min_len=2)}
    for t in list(found):
        found |= {w for pattern, other in SAME_THING if re.search(pattern, t) for w in other.split()}
        # 'Basilikumblätter' -> 'Basilikum', 'Knoblauchzehen' -> 'Knoblauch'
        short = re.sub(PIECE_RE + r"$", "", t)
        if len(short) >= 4:
            found.add(short)
    return found


# Teile und Zuschnitte: Der Text nennt 'Avocadohälften', die Liste 'Avocados' –
# oder umgekehrt die Liste 'Basilikumblätter' und der Text 'Basilikum'.
PIECE_RE = (r"(?:blätter|blättern|zehen?|röschen|hälften?|scheiben?|stifte|stiften|würfeln?|"
            r"spänen?|krümeln?|streifen|ringen?|spalten|stücken?|kernen?|steine)")
# Andere Wörter für dieselbe Zutat: Muster für die Zutat -> Wörter im Schritt.
SAME_THING = [
    (r"zitronen?$", "zitronensaft zitronenabrieb zitronenschale zitronenzesten saft abrieb"),
    (r"limetten?$", "limettensaft limettenabrieb limettenschale saft abrieb"),
    (r"orangen?$", "orangensaft orangenabrieb orangenschale saft abrieb"),
    (r"^muskatnuss$", "muskat"), (r"^mayonnaise$", "mayo"), (r"^mayo$", "mayonnaise"),
    (r"^panko", "panko"), (r"^ciabatta", "ciabatta"), (r"^paprika$", "paprikagewürz"),
    (r"^hokkaido", "hokkaido"), (r"^naturtofu$", "natur"), (r"^mexican$", "reis"),
    (r"^hähnchenstücke$", "hähnchenersatz"), (r"^edamame$", "tkedamame"),
    (r"^(farfalle|fusilli|makkaroni|tortiglioni|orzonudeln|bandnudeln|ramennudeln|mienudeln)$", "nudeln pasta"),
    (r"(buns|brötchen)$", "buns bun brötchen"), (r"^eier$", "ei"), (r"^cheddar$", "käse"),
]


GENERIC_MENTIONS = {"sauce", "soße", "sosse", "dressing", "creme", "masse", "mischung",
                    "füllung", "marinade", "dip"}


def mention_hit(word, original, token):
    """Nennt dieses Wort die Zutat? Nur Nomen, also großgeschriebene Wörter:
    'salzen', 'pfeffern' oder 'garnieren' sind Tätigkeiten, keine Zutaten.
    Kurze Wörter (Öl, Ei) zählen nur exakt oder als Plural – sonst trifft 'In'
    den Rotwein. Einzige Ausnahme: 'Öl' steht im Text für das Olivenöl oder
    Sesamöl der Liste."""
    if not original[:1].isupper():
        return False
    # 'in die Sauce geben' meint die Sauce, die gerade entsteht – nicht die
    # Worcestershiresauce aus der Liste. Solche Sammelwörter nur exakt.
    if word in GENERIC_MENTIONS:
        return word == token
    short = re.sub(PIECE_RE + r"$", "", word)
    if short != word and len(short) >= 4 and (token_hit(short, token, inject=True)
                                              or token_hit(short, token.rstrip("n"), inject=True)):
        return True
    if len(word) < 4:
        if word in (token, token + "e", token + "er", token + "s"):
            return True
        return word == "öl" and token.endswith("öl")
    return token_hit(word, token, inject=True)


def token_hit(word, token, loose=False, inject=False):
    """Toleranter Vergleich: Plural, Genitiv und zusammengesetzte Wörter.

    Die Richtung entscheidet: im Deutschen steht der Kopf eines Kompositums hinten.
    'Salz' trifft 'Meersalz' und 'Wasser' trifft 'Leitungswasser' – dort ist das
    gesuchte Wort der Kopf, es geht also um dieselbe Sache. 'Pizza' trifft dagegen
    NICHT 'Pizza-Soße', denn dort ist es nur das Bestimmungswort: die Soße ist eine
    Zutat, die Pizza das Gericht. Genau diese Unterscheidung verhindert, dass in
    'eine Pizza formen' die Menge der Pizza-Soße landet.
    Mit loose=True zählt auch die schwache Richtung – das reicht, um in der Nähe
    einer Zahl überhaupt eine Zutat zu erkennen."""
    if len(word) < 4 or len(token) < 4 or word == 'auch':   # steckt in Knoblauch
        return False
    if word == token:
        return True
    longer, shorter = (word, token) if len(word) > len(token) else (token, word)
    if longer.startswith(shorter) and len(longer) - len(shorter) <= 3:
        return True          # Plural/Beugung: avocados <-> avocado
    if token.endswith(word):
        return True          # Zutat ist das Kompositum: 'Salz' meint 'Meersalz'
    if word.endswith(token):
        # Umgekehrt ist Vorsicht geboten: 'Salzwasser' im Schritt ist Kochwasser
        # und nicht die Zutat 'heißes Wasser'. Zum Erkennen reicht es, zum
        # Einsetzen einer Menge nicht.
        return not inject
    return loose and longer.startswith(shorter)


# Steht eines dieser Wörter neben einer Menge, ist die Menge pro Stück gemeint
# ('125 g große Patties') und darf nicht mit den Portionen wachsen.
PER_PIECE = re.compile(r"\bà\b|\bje\b|\bpro\b|Patties|Stücke|Teiglinge|Portionen|Bällchen|Kugeln", re.I)


# Zeitangaben, aus denen im Kochmodus ein Timer wird. Bereiche starten mit dem
# unteren Wert – lieber einmal nachschauen als etwas verbrennen lassen.
TIME_RE = re.compile(
    r"(?<![\w])(?P<a>\d+(?:[.,]\d+)?)\s*(?:[–-]\s*(?P<b>\d+(?:[.,]\d+)?))?\s*"
    r"(?P<unit>Sekunden|Sek\.|Minuten|Min\.|Min\b|Stunden|Std\.)"
)
TIME_FACTOR = {"sek": 1, "min": 60, "std": 3600, "stu": 3600}


def time_seconds(value, unit):
    key = unit.lower()[:3]
    return int(value * TIME_FACTOR.get(key, 60))


ADJECTIVE_RE = re.compile(r"(?:ge\w{3,}|ausge\w+|abge\w+|\w+isch|\w+iert|frisch|rot|grün|schwarz|braun|weich|reif|"
                          r"klein|kalt|warm|heiß|lauwarm|restlich)(?:e|en|em|er|es)")


def is_clove(item):
    return bool(re.match(r"knoblauchzehen?\b", item["name"], re.I)) and not item["amount"]["unit"]


def annotate_steps(step_groups, ingredient_groups, title=""):
    """Zerlegt jeden Schritt in Text- und Mengenstücke.

    Zwei Fälle:
    - Der Schritt nennt die Menge bereits ('mit 600 ml Wasser') -> Menge wird als
      skalierbares Stück markiert, sofern in der Nähe eine bekannte Zutat steht.
    - Der Schritt nennt nur die Zutat ('Salz hinzugeben') -> die Menge aus der
      Zutatenliste wird davorgesetzt, aber nur bei der ersten Erwähnung im Rezept
      und nur, wenn dort eine echte Zahl steht (kein 'nach Bedarf').
    """
    ingredients = [
        # 'Knoblauch fein hacken' meint die Knoblauchzehen der Liste.
        {"tokens": word_tokens(it["name"]) | ({"knoblauch"} if is_clove(it) else set()),
         "mentions": mention_tokens(it["name"]),
         "name": it["name"], "amount": it["amount"], "done": False}
        for g in ingredient_groups for it in g["items"]
    ]

    def find_ingredient(word, loose=False):
        """Irgendeine passende Zutat – für die Frage 'steht hier überhaupt eine Zutat'."""
        for ing in ingredients:
            if any(token_hit(word, t, loose) for t in ing["tokens"]):
                return ing
        return None

    def next_unused(word):
        """Die erste noch nicht erwähnte Zutat dieses Namens.

        Sojasauce steht dreimal in der Liste – die zweite Erwähnung im Text meint
        den zweiten Eintrag, nicht wieder den ersten. Passen dagegen mehrere
        VERSCHIEDENE Zutaten ('Tofu' -> Naturtofu und Räuchertofu), bleibt offen,
        welche gemeint ist: dann lieber keine Menge als die falsche."""
        hits = [ing for ing in ingredients
                if not ing["done"] and ing["amount"]["qty"] is not None
                and any(token_hit(word, t, inject=True) for t in ing["tokens"])]
        if not hits:
            return None
        if len({h["name"].lower() for h in hits}) > 1:
            return None
        return hits[0]

    for group in step_groups:
        for step in group["items"]:
            text = normalize_fractions(step["text"])
            step["text"] = text
            spans = []     # (start, end, teil) – was gerendert wird
            claimed = []   # (start, end) – Textbereiche, die schon eine Zutat benennen

            def occupied(start, end):
                """Liegt in diesem Textstück schon eine Menge? Eingefügte Mengen
                haben die Breite null und gehören zum Wort direkt dahinter –
                sonst bekäme 'Paprika edelsüß' zweimal eine Menge davor."""
                for st, e, _ in spans:
                    if st == e:
                        if start <= st <= end:
                            return True
                    elif st < end and start < e:
                        return True
                # Innerhalb eines erkannten Zutatennamens darf kein zweites Mal
                # zugeordnet werden: in 'passierte Tomaten' ist 'Tomaten' bereits
                # vergeben und meint nicht die Kirschtomaten weiter unten.
                return any(st < end and start < e for st, e in claimed)

            # 1. Mengen, die schon im Text stehen
            for m in INLINE_RE.finditer(text):
                tail = text[m.end():m.end() + 60]
                head = text[max(0, m.start() - 40):m.start()]
                # Nicht nur ob, sondern WO die Zutat steht – sie wird später
                # gemeinsam mit der Menge hervorgehoben.
                candidates = [(m.end() + w.start(), m.end() + w.end(), w.group(0))
                              for w in list(re.finditer(r"[A-Za-zäöüßÄÖÜ]+", tail))[:4]]
                head_start = max(0, m.start() - 40)
                candidates += [(head_start + w.start(), head_start + w.end(), w.group(0))
                               for w in list(re.finditer(r"[A-Za-zäöüßÄÖÜ]+", head))[-3:]]
                hit, item_at = None, None
                for start, end, w in candidates:
                    found = find_ingredient(w.lower(), loose=True)
                    if found:
                        hit, item_at = found, (start, end)
                        break
                if not hit:
                    continue
                if PER_PIECE.search(text[max(0, m.start() - 25):m.end() + 25]):
                    continue
                hit["done"] = True
                spans.append((m.start(), m.end(), {
                    "type": "amount",
                    "qty": to_num(m.group("a")),
                    "qtyTo": to_num(m.group("b")) if m.group("b") else None,
                    "unit": m.group("unit"),
                    "added": False,
                }))
                if item_at and not occupied(*item_at):
                    spans.append((item_at[0], item_at[1],
                                  {"type": "item", "value": text[item_at[0]:item_at[1]]}))

            # 2a. Mehrwortige Zutatennamen zuerst: 'Paprika edelsüß' ist eindeutiger
            #     als 'Paprika' und darf den Treffer nicht an die Kurzform verlieren.
            for ing in sorted(ingredients, key=lambda i: -len(i["name"])):
                if ing["done"] or ing["amount"]["qty"] is None:
                    continue
                phrase = re.sub(r"\(.*?\)", "", ing["name"]).strip()
                if len(phrase.split()) < 2:
                    continue
                m = re.search(r"(?<![\wäöüß])" + re.escape(phrase) + r"(?![\wäöüß])",
                              text, re.I)
                if not m or occupied(m.start(), m.end()):
                    continue
                ing["done"] = True
                claimed.append((m.start(), m.end()))
                a = ing["amount"]
                spans.append((m.start(), m.start(), {
                    "type": "amount", "qty": a["qty"], "qtyTo": a["qtyTo"],
                    "unit": a["unit"], "added": True,
                }))
                spans.append((m.start(), m.end(),
                              {"type": "item", "value": text[m.start():m.end()]}))

            # 2b. Zutaten ohne Menge im Text -> Menge ergänzen
            for m in re.finditer(r"[^\W\d_]{4,}", text):
                if occupied(m.start(), m.end()):
                    continue
                before = text[max(0, m.start() - 30):m.start()]
                if INLINE_RE.search(before) and len(before.strip()) < 12:
                    continue
                word = m.group(0).lower()
                # Teil eines Kompositums ('Kokos-Sriracha-Sauce') ist kein
                # eigenständiger Zutatenverweis – dort darf nichts eingeschoben werden.
                if text[m.start() - 1:m.start()] == "-" or text[m.end():m.end() + 1] == "-":
                    continue
                hit = next_unused(word)
                if not hit or hit["amount"]["qty"] is None:
                    continue
                # Steht die Einheit schon im Satz ('mit einem Spritzer Zitronensaft'),
                # würde die Ergänzung sie verdoppeln.
                # Wortgrenzen beachten: sonst findet die Einheit 'g' sich in
                # 'gemeinsam' wieder und die Menge fiele stillschweigend weg.
                unit = (hit["amount"]["unit"] or "").strip()
                if unit and re.search(r"(?<![a-zäöüß])" + re.escape(unit) + r"(?![a-zäöüß])",
                                      text[max(0, m.start() - 22):m.start()], re.I):
                    continue
                hit["done"] = True
                a = hit["amount"]
                clove = word == "knoblauch" and is_clove(hit)
                spans.append((m.start(), m.start(), {
                    "type": "amount",
                    "qty": a["qty"],
                    "qtyTo": a["qtyTo"],
                    "unit": ("Zehe" if (a["qtyTo"] or a["qty"]) <= 1 else "Zehen") if clove else a["unit"],
                    "added": True,
                }))
                spans.append((m.start(), m.end(),
                              {"type": "item", "value": m.group(0)}))

            # 2c. Jede weitere Nennung einer Zutat wird hervorgehoben, auch ohne
            #     Menge: optionale Zutaten, 'nach Bedarf', die zweite Erwähnung
            #     oder mehrdeutige Treffer ('Tofu'). Beim Kochen sucht das Auge
            #     die Zutaten im Text – eine fehlende Markierung sieht aus, als
            #     gehöre das Wort nicht zur Liste.
            # Alle Buchstaben, nicht nur deutsche: 'TK-Mantı' endet auf ein ı.
            for m in re.finditer(r"[^\W\d_]+(?:-[^\W\d_]+)*", text):
                if occupied(m.start(), m.end()):
                    continue
                original = m.group(0)
                word = original.lower().replace("-", "")
                if any(mention_hit(word, original, t)
                       for ing in ingredients for t in ing["mentions"]):
                    spans.append((m.start(), m.end(), {"type": "item", "value": original}))

            # 2d. 'Rote Zwiebel', 'griechischen Joghurt': Das Eigenschaftswort wird
            #     mit hervorgehoben, wenn es auch in der Zutatenliste davorsteht.
            #     Eine ergänzte Menge steht immer vor dem Eigenschaftswort, sonst
            #     hieße es 'geriebenen 1 Zehe Knoblauch'.
            for n, (start, end, piece) in enumerate(spans):
                lead = re.search(r"([^\W\d_]+) $", text[:start]) if piece["type"] == "item" else None
                if not lead or lead[1].lower() in ("und", "oder", "mit", "inzwischen", "zwischen") or any(s < lead.end(1) and lead.start() < e for s, e, _ in spans):
                    continue
                same = any(re.search(r"(?<!\w)" + re.escape(lead[1].lower()[:max(4, len(lead[1]) - 2)])
                                     + r"\w{0,3} (?=" + re.escape(piece["value"].lower()[:-1]) + r")", ing["name"].lower())
                           for ing in ingredients)
                if not same and not ADJECTIVE_RE.fullmatch(lead[1]):
                    continue
                for k, (s, e, p) in enumerate(spans):
                    if s == e == start and p["type"] == "amount":
                        spans[k] = (lead.start(), lead.start(), p)
                if same:
                    spans[n] = (lead.start(), end, {"type": "item", "value": text[lead.start():end]})

            # 3. Zeitangaben – nur wo noch keine Menge markiert ist
            for m in TIME_RE.finditer(text):
                if occupied(m.start(), m.end()):
                    continue
                seconds = time_seconds(to_num(m.group("a")), m.group("unit"))
                if not 30 <= seconds <= 24 * 3600:
                    continue
                spans.append((m.start(), m.end(), {
                    "type": "time",
                    "seconds": seconds,
                    "value": text[m.start():m.end()],
                }))

            if not spans:
                step["parts"] = [{"type": "text", "value": text}]
                continue

            spans.sort(key=lambda s: (s[0], s[1]))
            parts, cursor = [], 0
            for start, end, piece in spans:
                if start > cursor:
                    parts.append({"type": "text", "value": text[cursor:start]})
                parts.append(piece)
                cursor = end
            if cursor < len(text):
                parts.append({"type": "text", "value": text[cursor:]})
            step["parts"] = parts
    return step_groups


# ------------------------------------------------------------------------ Tags
# Tags kommen aus zwei Quellen: aus dem Feld "Tags" in Notion (kommagetrennt)
# und aus diesen Regeln. Beides wird zusammengeführt.
#
# Jede Regel sagt, WO gesucht wird – das entscheidet über die Trefferqualität:
# ein Gerichttyp steht im Titel oder in den Zutaten, eine Zubereitungsart in den
# Schritten, ein Hinweis auf Vorkochen in den Tipps. Sucht man überall, wird aus
# "schmeckt auch auf Brot" fälschlich ein Brotrezept.
# "min" verlangt mehrere Treffer – eine einzelne Sojasauce macht noch kein
# asiatisches Gericht.
TAG_RULES = {
    "Frühstück":      {"fields": ["title"], "ends": True, "words": ["brot", "brötchen", "quarkstangen", "hüttenkäse"]},
    # "bbq" fehlt bewusst: eine BBQ-Sauce im Ofen ist kein Grillrezept.
    "Grillen":        {"fields": ["steps", "tips"], "words": ["plancha", "angrillen", "grillen", "holzkohle", "gasgrill", "grillrost", "räucherbox", "räuchern", "pizzaofen"]},
    "Ofengericht":    {"fields": ["steps"], "words": ["ofen", "backofen", "backblech", "umluft", "heißluft", "ober-/unterhitze"]},
    "Pfannengericht": {"fields": ["steps"], "words": ["pfanne", "anbraten", "anschwitzen"]},
    "Pasta":          {"fields": ["title", "ingredients"], "words": ["pasta", "nudeln", "ravioli", "tagliatelle", "orzo", "bandnudeln", "spaghetti", "fusilli", "mantı", "manti"]},
    "Burger":         {"fields": ["title", "ingredients"], "words": ["burger", "patty", "patties", "buns"]},
    # Zwei Wege zum Tag: der Titel nennt das Gebäck, oder es steckt ein echter Teig
    # dahinter. Ein Esslöffel Mehl zum Andicken macht aus Patatas Bravas noch
    # kein Brotrezept – deshalb zählt Mehl allein nicht.
    "Brot & Teig":    [{"fields": ["title"], "ends": True, "words": ["brot", "brötchen", "teig", "ciabatta", "buns"]},
                       {"fields": ["ingredients"], "ends": True, "words": ["hefe", "hartweizengrieß", "hartweizengriess"]}],
    "Bowl & Salat":   {"fields": ["title"], "words": ["bowl", "salat", "slaw"]},
    # Vorräte wie Pesto oder Nudelteig halten naturgemäß – das sagt nichts
    # darüber, ob sich eine Mahlzeit vorkochen lässt. Deshalb nicht für "Zutat".
    "Meal Prep":      {"fields": ["tips"], "not_categories": ["Zutat"], "words": ["nächsten tag", "einfrieren", "vorkochen", "vorrat", "hält sich", "am vorabend", "aufgewärmt", "durchgezogen", "vorher zubereiten"]},
    "Italienisch":    {"fields": ["ingredients"], "min": 2, "words": ["mozzarella", "parmesan", "pesto", "ricotta", "ciabatta", "basilikum", "orzo"]},
    "Asiatisch":      {"fields": ["ingredients"], "min": 2, "words": ["sojasauce", "sriracha", "ingwer", "kokosmilch", "edamame", "currypaste", "sesamöl", "reisessig", "mie-nudeln"]},
    "Orientalisch":   {"fields": ["ingredients"], "min": 2, "words": ["kreuzkümmel", "kurkuma", "couscous", "bulgur", "tahini", "granatapfel", "harissa", "ajvar", "cumin"]},
}

# Tierische Zutaten. Fleisch fehlt in dieser Sammlung durchgehend, deshalb wäre
# ein Tag "Vegetarisch" auf allen 30 Rezepten – als Filter wertlos. "Vegan"
# unterscheidet dagegen wirklich.
NOT_VEGAN = ["ei", "eier", "eigelb", "eiweiß", "butter", "milch", "sahne", "quark",
             "joghurt", "käse", "honig", "mozzarella", "parmesan", "feta", "halloumi",
             "ricotta", "brie", "crème", "mayo", "frischkäse", "cheddar", "ziegenfrischkäse",
             "burrata", "mascarpone", "schmand", "creme fraiche", "reibekäse", "hack",
             "hähnchen", "rind", "schwein", "speck", "schinken", "thunfisch", "lachs"]


# Zusammensetzungen, die trotz des Namens pflanzlich sind
VEGAN_ANYWAY = {"erdnussbutter", "kokosmilch", "mandelmilch", "sojamilch", "hafermilch",
                "erdnussmus", "kokosjoghurt", "sojajoghurt", "pflanzenmilch"}


def contains(haystack, needle, ends=False):
    """Wortgrenzen beachten: 'bun' darf nicht in 'Buntes' treffen.
    Mit ends=True zählt auch das Ende eines zusammengesetzten Wortes,
    damit 'brot' in 'Blitzbrot' und 'mehl' in 'Dinkelmehl' greift."""
    head = r"[a-zäöüß]*" if ends else r"(?<![a-zäöüß])"
    return re.search(head + re.escape(needle) + r"(?![a-zäöüß])", haystack) is not None


def has_animal_product(ingredients):
    """Prüft das Grundwort jeder Zutat: 'Magerquark' endet auf Quark und ist damit
    tierisch, 'Erdnussbutter' endet zwar auf Butter, steht aber auf der Ausnahmeliste."""
    for word in re.findall(r"[a-zäöüß]+", ingredients):
        if word in VEGAN_ANYWAY:
            continue
        if any(word == n or word.endswith(n) for n in NOT_VEGAN):
            return True
    return False


def derive_tags(recipe, manual):
    """Manuelle Tags aus Notion plus automatisch erkannte, ohne Dopplungen."""
    ingredients = " ".join(it["name"] for g in recipe["ingredientGroups"]
                           for it in g["items"]).lower()
    fields = {
        "title": recipe["title"].lower(),
        "ingredients": ingredients,
        # Bei Varianten zählen alle Zubereitungen ("im Ofen" steckt evtl. nur in einer)
        "steps": " ".join(s["label"] + " " + s["text"]
                          for groups in ([v["stepGroups"] for v in recipe.get("stepVariants", [])]
                                         or [recipe["stepGroups"]])
                          for g in groups for s in g["items"]).lower(),
        "tips": " ".join(recipe["tips"]).lower(),
    }

    tags = list(manual)
    for tag, rules in TAG_RULES.items():
        if tag in tags:
            continue
        for rule in (rules if isinstance(rules, list) else [rules]):
            if recipe["category"] in rule.get("not_categories", []):
                continue
            text = " ".join(fields[f] for f in rule["fields"])
            hits = sum(1 for w in rule["words"] if contains(text, w, rule.get("ends", False)))
            if hits >= rule.get("min", 1):
                tags.append(tag)
                break

    if not has_animal_product(ingredients):
        tags.append("Vegan")
    if recipe["time"] and recipe["time"] <= 30:
        tags.append("Schnell")
    return sorted(set(tags))


# ------------------------------------------------------- Frische Zutaten
# Whitelist statt Ausschlussliste: nur was hier steht, gilt als schnell
# verderblich. Alles andere - Mehl, Nudeln, Kichererbsen, Gewuerze, Konserven -
# ist damit automatisch Vorrat, ohne dass es aufgezaehlt werden muss.
# Links steht der gemeinsame Name, damit Kirschtomaten und Rispentomaten als
# dieselbe Zutat zusammenfinden. Lange haltbares Gemuese (Zwiebel, Knoblauch,
# Moehre, Kuerbis, Kartoffel) fehlt bewusst: es zwingt zu nichts.
FRESH_INGREDIENTS = {
    "Tomaten": ["tomate", "tomaten", "kirschtomaten", "cherrytomaten", "rispentomaten"],
    "Gurke": ["gurke", "salatgurke"],
    "Avocado": ["avocado", "avocados"],
    "Zitrone": ["zitrone", "zitronensaft"],
    "Limette": ["limette", "limettensaft"],
    "Granatapfel": ["granatapfel", "granatapfelkerne"],
    "Mango": ["mango"],
    "Pfirsich": ["pfirsich", "pfirsiche"],
    "Minze": ["minze"],
    "Petersilie": ["petersilie"],
    "Basilikum": ["basilikum", "basilikumblaetter"],
    "Koriander": ["koriander"],
    "Dill": ["dill"],
    "Thymian": ["thymian"],
    "Rosmarin": ["rosmarin"],
    "Schnittlauch": ["schnittlauch"],
    "Fruehlingszwiebeln": ["fruehlingszwiebel", "fruehlingszwiebeln"],
    "Blattsalat": ["babyspinat", "spinat", "rucola", "feldsalat"],
    "Paprika": ["paprika"],
    "Chili": ["chilischote", "jalapeno"],
    "Zucchini": ["zucchini"],
    "Blumenkohl": ["blumenkohl"],
    "Weißkohl": ["weisskohl", "spitzkohl"],
    "Pilze": ["austernpilze", "champignons", "kraeuterseitlinge"],
    "Ingwer": ["ingwer"],
    "Mozzarella": ["mozzarella", "bueffelmozzarella"],
    "Burrata": ["burrata"],
    "Feta": ["feta"],
    "Halloumi": ["halloumi"],
    "Ricotta": ["ricotta"],
    "Brie": ["brie"],
    "Frischkäse": ["frischkaese", "huettenkaese"],
    "Joghurt": ["joghurt", "skyr"],
    "Quark": ["quark"],
    "Sahne": ["sahne", "schmand", "fraiche"],
    "Milch": ["milch"],
    "Eier": ["ei", "eier", "eigelb", "eiweiss"],
    "Tofu": ["tofu"],
}

# Diese Zusaetze machen aus einer frischen Zutat ein Vorratsprodukt
PRESERVED = ["getrocknet", "tk", "gefroren", "dose", "passiert", "stueckige",
             "mark", "pulver", "sirup", "essig", "gewuerzgurke", "mandelmilch",
             "kokosmilch", "pflanzenmilch", "sojamilch", "hafermilch", "paniermehl",
             "pankomehl", "sauce", "sosse"]


def _fold(text):
    text = text.lower()
    for a, b in (("ae", "ae"), ("\u00e4", "ae"), ("\u00f6", "oe"),
                 ("\u00fc", "ue"), ("\u00df", "ss")):
        text = text.replace(a, b)
    return text


def fresh_ingredients(ingredient_groups):
    """Welche schnell verderblichen Zutaten kommen im Rezept vor?"""
    found = []
    for g in ingredient_groups:
        for it in g["items"]:
            name = _fold(it["name"])
            if any(p in name for p in PRESERVED):
                continue
            # Klammerzusätze zählen nicht mit: 'vgl. Eiernudelteig' ist ein
            # Verweis auf ein anderes Rezept, keine Zutat dieses Rezepts.
            words = re.findall(r"[a-z]+(?:-[a-z]+)*", re.sub(r"\(.*?\)", " ", name))
            for canonical, patterns in FRESH_INGREDIENTS.items():
                if canonical in found:
                    continue
                for word in words:
                    word = word.replace("-", "")
                    # Plural mitdenken: 'Bio-Zitronen' meint dieselbe Zitrone
                    # Plural mitdenken, jede Endung einzeln prüfen:
                    # 'Bio-Zitronen' ohne 'n' ergibt 'biozitrone' und trifft.
                    forms = {word} | {word[:-len(e)] for e in ("en", "n", "s")
                                      if word.endswith(e)}
                    # Kurze Stichwörter nur exakt vergleichen – sonst fände
                    # 'ei' sich in 'fein' wieder und Parmesan enthielte Eier.
                    if any(w == pat or (len(pat) >= 4 and w.endswith(pat)
                                        and len(w) - len(pat) <= 8)
                           for w in forms for pat in patterns):
                        found.append(canonical)
                        break
    return sorted(found)


# ------------------------------------------------------------------- Bilder
IMAGE_DIR = ROOT / "public" / "bilder"
IMAGE_SUFFIXES = (".jpg", ".jpeg", ".png", ".webp", ".avif")


def find_image(recipe_id):
    """Sucht public/bilder/<rezept-id>.<endung>.

    Der Dateiname ist die Rezept-ID – dieselbe, die auch in der URL steht.
    Damit braucht es keine Zuordnungstabelle: Bild ablegen genügt.
    An die URL kommt ein Hash des Inhalts, damit ein ausgetauschtes Bild
    nicht aus dem Browser-Cache kommt.
    """
    for suffix in IMAGE_SUFFIXES:
        path = IMAGE_DIR / f"{recipe_id}{suffix}"
        if path.exists():
            digest = hashlib.sha1(path.read_bytes()).hexdigest()[:8]
            return f"bilder/{path.name}?v={digest}"
    return ""


def parse_file(path):
    raw = path.read_text(encoding="utf-8")
    lines = raw.splitlines()
    title = next((l[2:].strip() for l in lines if l.startswith("# ")), path.stem)
    start = lines.index("# " + title) + 1 if "# " + title in lines else 0

    meta, i = {}, start
    while i < len(lines) and not lines[i].startswith("## "):
        m = re.match(r"^([A-Za-zÄÖÜäöüß ]+):\s*(.+)$", lines[i].strip())
        if m:
            meta[m.group(1).strip()] = m.group(2).strip()
        i += 1

    sections = split_sections("\n".join(lines[i:]))
    caps = sections.get("_captions", {})

    kcal = None
    for row in parse_nutrition(sections.get("nutrition", [])):
        if "kalorien" in row["label"].lower() or "energie" in row["label"].lower():
            m = re.search(r"(\d+)", row["value"])
            if m:
                kcal = int(m.group(1))

    ingredients, ing_notes = parse_ingredients(sections.get("ingredients", []))

    # Zubereitung: eine oder mehrere Varianten. Mengen werden je Variante
    # eingesetzt (erste Nennung in *dieser* Zubereitung), sonst fehlten sie in
    # der zweiten. stepGroups ist immer die erste – Bring! und alles, was keine
    # Varianten kennt, sieht so ein ganz normales Rezept.
    variants = [{"name": name, **variant_info(sections[key]),
                 "stepGroups": annotate_steps(parse_steps(sections[key]), ingredients, title)}
                for name, key in sections.get("_variants", [])]
    variants = [v for v in variants if v["stepGroups"]]
    for v in variants:
        v["tools"] = find_tools(v["name"], v["stepGroups"], meta.get("Geräte", ""))
    plain = annotate_steps(parse_steps(sections.get("steps", [])), ingredients, title)
    step_groups = variants[0]["stepGroups"] if variants else plain

    recipe = {
        "id": slugify(title),
        "title": title,
        "category": meta.get("Kategorie", "Sonstiges"),
        "servings": int(re.sub(r"\D", "", meta.get("Portionen", "0")) or 0),
        "time": int(re.sub(r"\D", "", meta.get("Zubereitungszeit", "0")) or 0),
        "source": meta.get("Quelle", ""),
        "lead": meta.get("Vorlauf", ""),
        "kcal": kcal,
        "ingredientGroups": ingredients,
        "ingredientNotes": ing_notes,
        "ingredientCount": sum(len(g["items"]) for g in ingredients),
        "stepGroups": step_groups,
        "tools": variants[0]["tools"] if variants else find_tools("", plain, meta.get("Geräte", "")),
        "tips": parse_tips(sections.get("tips", [])),
        "nutrition": parse_nutrition(sections.get("nutrition", [])),
        "nutritionNote": caps.get("nutrition", ""),
        "file": path.name,
        "fresh": fresh_ingredients(ingredients),
    }
    compute_nutrition(recipe)
    if len(variants) > 1:
        recipe["stepVariants"] = variants
    # "Dazu: Traubensaft-Soße, Honig-Thymian-Möhren" – verwandte Rezepte
    # (Menü, Teig + Sauce …). Aufgelöst wird erst in main(), wenn alle
    # Rezepte bekannt sind.
    recipe["_dazu"] = meta.get("Dazu", "")
    # "Menü: Grillabend; Italienischer Abend" – ganze Menüs. Alle Rezepte mit
    # demselben Menünamen gehören zusammen (und sind automatisch verknüpft).
    # Getrennt wird mit Semikolon, Menünamen dürfen Kommas enthalten.
    menus = [m.strip() for m in meta.get("Menü", "").split(";") if m.strip()]
    if menus:
        recipe["menus"] = menus
    recipe["image"] = find_image(recipe["id"])
    manual = [t.strip() for t in re.split(r"[,;]", meta.get("Tags", "")) if t.strip()]
    recipe["tags"] = derive_tags(recipe, manual)
    return recipe


def iso_duration(minutes):
    return f"PT{int(minutes)}M" if minutes else ""


def ingredient_line(item):
    """'1000 g Mehl' – so, wie Bring! eine Zutatenzeile erwartet."""
    a = item["amount"]
    parts = []
    if a["prefix"]:
        parts.append(a["prefix"])
    if a["qty"] is not None:
        q = a["qty"]
        num = str(int(q)) if float(q).is_integer() else str(q).replace(".", ",")
        if a["qtyTo"] is not None:
            t = a["qtyTo"]
            num += "-" + (str(int(t)) if float(t).is_integer() else str(t).replace(".", ","))
        parts.append(num)
    if a["unit"] and a["unit"] not in NO_QUANTITY:
        parts.append(a["unit"])
    parts.append(item["name"])
    return " ".join(parts)


# Adresse der veröffentlichten Seite. Netlify setzt URL beim Build selbst;
# lokal greift der Standardwert.
SITE_URL = (os.environ.get("URL") or os.environ.get("DEPLOY_PRIME_URL")
            or "https://rezepteheft.netlify.app").rstrip("/")


def write_recipe_pages(recipes):
    """Erzeugt pro Rezept eine eigene Seite mit schema.org-Auszeichnung.

    Bring! ruft beim Import die URL serverseitig ab und liest dort das Rezept aus –
    die App selbst kann es nicht liefern, weil ihre Inhalte erst im Browser
    entstehen. Diese Seiten sind die maschinenlesbare Fassung dafür und leiten
    Besucher direkt in die App weiter.
    """
    out = ROOT / "public" / "rezept"
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("*.html"):
        f.unlink()

    for r in recipes:
        items = [it for g in r["ingredientGroups"] for it in g["items"]]
        data = {
            "@context": "https://schema.org",
            "@type": "Recipe",
            "name": r["title"],
            "author": {"@type": "Person", "name": r["source"] or "Private Sammlung"},
            "recipeCategory": r["category"],
            "recipeYield": f"{r['servings']} Portionen" if r["servings"] else "",
            "totalTime": iso_duration(r["time"]),
            "recipeIngredient": [line for it in items for line in (
                [p["name"] for p in it["parts"]] if it.get("parts") else [ingredient_line(it)])],
            "recipeInstructions": [
                {"@type": "HowToStep", "text": (s["label"] + ": " if s["label"] else "") + s["text"]}
                for g in r["stepGroups"] for s in g["items"]
            ],
        }
        if r.get("image"):
            # Absolute URL: schema.org erwartet unter "image" eine Adresse.
            # Ein relativer Pfad ("../bilder/...") ließ den Bring!-Import mit
            # "falsches Format" scheitern – der Parser läuft auf Bring-Servern
            # und kann einen relativen Pfad nicht auflösen.
            data["image"] = f"{SITE_URL}/{r['image'].split('?')[0]}"
        if r["kcal"]:
            data["nutrition"] = {"@type": "NutritionInformation",
                                 "servingSize": "100 g",
                                 "calories": f"{r['kcal']} kcal"}
        data = {k: v for k, v in data.items() if v}

        html = f"""<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{esc_html(r['title'])}</title>
<link rel="icon" type="image/png" sizes="32x32" href="../icons/favicon-32.png">
<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">
<link rel="canonical" href="{SITE_URL}/#/r/{r['id']}">
<script type="application/ld+json">
{json.dumps(data, ensure_ascii=False, indent=1)}
</script>
<style>
 body {{ font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto;
        padding: 0 1.5rem; line-height: 1.6; color: #141A15; background: #E8EBE3; }}
 h1 {{ line-height: 1.1; }} li {{ margin: .2rem 0; }}
 a {{ color: #2F5D45; }}
</style>
</head>
<body>
<h1>{esc_html(r['title'])}</h1>
<p>{r['servings']} Portionen · {r['time']} Minuten</p>
<h2>Zutaten</h2>
<ul>{"".join(f"<li>{esc_html(line)}</li>" for line in data["recipeIngredient"])}</ul>
<h2>Zubereitung</h2>
<ol>{"".join(f"<li>{esc_html(s['text'])}</li>" for s in data.get("recipeInstructions", []))}</ol>
<p><a href="../#/r/{r['id']}">Rezept in der App öffnen</a></p>
</body>
</html>
"""
        (out / f"{r['id']}.html").write_text(html, encoding="utf-8")
    return len(recipes)


def esc_html(text):
    return (str(text).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


def stamp_assets():
    """Hängt an CSS, JS und Daten einen Hash ihres Inhalts als ?v= an.

    Ohne das behält ein Browser die alte assets/app.js bis zu einer Stunde im
    Cache, bekommt aber sofort das neue index.html – neues HTML trifft dann auf
    altes JavaScript, das nach Elementen sucht, die es nicht mehr gibt, und die
    Seite bleibt leer. Mit Hash ändert sich die URL bei jeder Änderung, der
    Browser lädt zwingend neu, und unveränderte Dateien bleiben im Cache.
    """
    index = ROOT / "public" / "index.html"
    html = index.read_text(encoding="utf-8")
    for rel in ("assets/style.css", "assets/config.js", "assets/app.js", "data/recipes.js"):
        path = ROOT / "public" / rel
        if not path.exists():
            continue
        digest = hashlib.sha1(path.read_bytes()).hexdigest()[:10]
        html = re.sub(re.escape(rel) + r'(\?v=[0-9a-f]+)?', f"{rel}?v={digest}", html)
    index.write_text(html, encoding="utf-8")
    return True


def link_related(recipes):
    """Löst die "Dazu:"-Zeilen auf und verknüpft in beide Richtungen.

    Steht beim Wellington "Dazu: Traubensaft-Soße", zeigt auch die Soße das
    Wellington – man muss die Verbindung nur an einer Stelle eintragen.
    Unbekannte Titel werden als Hinweis gemeldet, nicht stillschweigend
    verworfen.
    """
    by_id = {r["id"]: r for r in recipes}
    links = {r["id"]: [] for r in recipes}

    def add(a, b):
        if a != b and b not in links[a]:
            links[a].append(b)

    def resolve(raw):
        # Titel werden mit Komma getrennt – manche Titel enthalten selbst ein
        # Komma ("… mit brauner Butter, Pistazien & Honig"). Deshalb Teile so
        # lange zusammensetzen, bis ein bekannter Titel entsteht.
        found, missing, buf = [], [], []
        for piece in [p.strip() for p in re.split(r"[,;]", raw) if p.strip()]:
            if buf and slugify(piece) in by_id and slugify(", ".join(buf + [piece])) not in by_id:
                missing.append(", ".join(buf))   # Tippfehler davor nicht mitschleppen
                buf = []
            buf.append(piece)
            if slugify(", ".join(buf)) in by_id:
                found.append(slugify(", ".join(buf)))
                buf = []
        if buf:
            missing.append(", ".join(buf))
        return found, missing

    for r in recipes:
        r.setdefault("_warnings", [])
        found, missing = resolve(r.pop("_dazu", ""))
        for title in missing:
            r["_warnings"].append(f"'Dazu: {title}' – kein Rezept mit diesem Titel gefunden")
        for target in found:
            add(r["id"], target)
            add(target, r["id"])
    # Rezepte eines Menüs kennen sich gegenseitig
    by_menu = {}
    for r in recipes:
        for m in r.get("menus", []):
            by_menu.setdefault(m, []).append(r["id"])
    for name, ids in by_menu.items():
        if len(ids) < 2:
            by_id[ids[0]]["_warnings"].append(f"'Menü: {name}' – nur ein Rezept in diesem Menü")
        for a in ids:
            for b in ids:
                add(a, b)
    for r in recipes:
        r["related"] =[{"id": t, "title": by_id[t]["title"], "category": by_id[t]["category"],
                         "image": by_id[t]["image"]} for t in links[r["id"]]]
        if not r["related"]:
            del r["related"]


def main():
    strict = "--strict" in os.sys.argv
    recipes = [parse_file(p) for p in sorted(SRC.glob("*.md"))]
    recipes.sort(key=lambda r: r["title"].lower())
    link_related(recipes)
    extra_warnings = {r["id"]: r.pop("_warnings", []) for r in recipes}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    unknown = {r["id"]: r.pop("_unknownFood", []) for r in recipes}
    grams = {r["id"]: r.pop("_grams", []) for r in recipes}
    if "--naehrwerte" in os.sys.argv:   # Rechenweg je Rezept zum Nachprüfen
        for r in recipes:
            print(f"\n{r['title']} ({r['servings']} Portionen): {r.get('portion')}")
            for name, g, kcal in grams[r["id"]]:
                print(f"  {g:6.0f} g {kcal:6.0f} kcal  {name}")
    payload = json.dumps(recipes, ensure_ascii=False, indent=1)
    OUT.write_text(
        "// Automatisch erzeugt von build.py – nicht manuell bearbeiten.\n"
        f"window.RECIPES = {payload};\n"
        "window.PANTRY = " + json.dumps([[g, [l for l, _ in e]] for g, e in PANTRY], ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    (OUT.parent / "recipes.json").write_text(payload, encoding="utf-8")
    pages = write_recipe_pages(recipes)
    stamp_assets()
    print(f"{len(recipes)} Rezepte -> {OUT.relative_to(ROOT)}")
    print(f"{pages} Rezeptseiten für den Bring!-Import -> public/rezept/\n")

    issues = 0
    for r in recipes:
        r["_unknownFood"] = unknown[r["id"]]
        warnings = validate(r) + extra_warnings.get(r["id"], [])
        flag = "!" if warnings else " "
        print(f"{flag} {r['title'][:38]:40s} {r['category'][:12]:13s} "
              f"{r['ingredientCount']:2d} Zutaten  "
              f"{sum(len(g['items']) for g in r['stepGroups']):2d} Schritte  "
              f"{len(r['tips'])} Tipps  {len(r['nutrition'])} Nährwerte")
        for msg in warnings:
            print(f"    → {msg}")
            issues += 1

    if issues:
        print(f"\n{issues} Hinweise. Rezepte funktionieren trotzdem, "
              f"nur eingeschränkt filter- oder skalierbar.")
        if strict:
            raise SystemExit(1)
    else:
        print("\nAlle Rezepte vollständig.")


if __name__ == "__main__":
    main()
