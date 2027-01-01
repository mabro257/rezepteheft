# Rezepte-App — Übergabe und Projektwissen

Stand: 94 Rezepte, live unter `rezepteheft.netlify.app`.

Dieses Dokument richtet sich an jemanden, der das Projekt zum ersten Mal sieht
und daran weiterarbeiten soll. Es beschreibt nicht nur *was* gebaut ist, sondern
*warum* es so gebaut ist — die meisten Eigenheiten sind Reaktionen auf konkrete
Fehler, die ohne Erklärung wie Willkür aussehen und beim Aufräumen versehentlich
zurückgebaut würden.

---

## 1. Was das ist

Eine private Rezeptsammlung als statische Website (Ausnahme: der freiwillige
gemeinsame Essensplan liegt in Supabase, 6.1). Für die Rezepte keine Datenbank, keine
Build-Tools, keine Abhängigkeiten außer der Python-Standardbibliothek. Es gibt
zwei Serverfunktionen: Rezepte und Vorschläge einreichen (6.2, 6.3) und den
Einkauf für den ganzen Plan ausgeben (Abschnitt 7).

**Bewusst privat:** `noindex` im HTML und als Kopfzeile `X-Robots-Tag`
(`netlify.toml`) hält Suchmaschinen fern. Kein Verbot in einer `robots.txt`
ergänzen: Dann dürften Suchmaschinen die Seite nicht lesen und sähen das
`noindex` nie. Die Seite bleibt über die Adresse für jeden erreichbar – Bring!
muss die Rezeptseiten lesen können. Quelle der Rezepte sind die Markdown-Dateien in
`recipes/` im Repository; daraus entstehen die Daten fürs Frontend.

Es gab früher einen Notion-Sync (`sync_notion.py`), der die Dateien aus einer
Notion-Datenbank erzeugt hat. Er wurde bewusst entfernt: Inzwischen stecken in
den Markdown-Dateien viele Korrekturen, die in Notion nie nachgetragen wurden –
Tags, entfernte Gerätemarken, ergänzte Nährwerte, korrigierte Portionsangaben.
Ein Sync hätte sie beim nächsten Build überschrieben. Das Repository ist damit
die alleinige Quelle.

Zielgruppe sind Endnutzer in der Küche, nicht Entwickler. Deshalb tauchen im
Interface keine Dateinamen, Formathinweise oder technischen Begriffe auf.

## 2. Datenfluss

```
recipes/*.md              ← Quelle der Wahrheit
      │  build.py         (Parser, Regeln, Anreicherung)
      ▼
public/data/recipes.js    ← window.RECIPES, vom Frontend direkt geladen
public/data/recipes.json  ← dasselbe als JSON, für Auswertungen
public/rezept/<id>.html   ← je Rezept eine Seite mit schema.org-Markup für Bring!
      │
      ▼
public/index.html + assets/  ← die eigentliche App
```

Ein Rezept ändern heißt: Markdown-Datei bearbeiten, `python3 build.py` laufen
lassen, committen, pushen.

## 3. Dateien

| Datei | Zweck |
| --- | --- |
| `build.py` | Parser und Regelwerk. Erzeugt Daten, Bring!-Seiten und Cache-Hashes. ~900 Zeilen, der inhaltliche Kern des Projekts |
| `public/index.html` | Statisches Grundgerüst, alles Weitere rendert JavaScript |
| `public/assets/app.js` | Filter, Suche, Rezeptansicht, Portionsrechner, Planungsmodus, Feedback |
| `public/assets/config.js` | Öffentliche Zugangsdaten zum Supabase-Projekt (6.1), leer = keine Anmeldung |
| `netlify/functions/erinnerung.mjs`, `supabase/erinnerung.sql`, `werkzeuge/` | Erinnerung an Vorbereitung und ihre Einrichtung (6.1) |
| `supabase/schema.sql` | Tabellen, Zugriffsregeln und Funktionen für den gemeinsamen Plan |
| `public/assets/style.css` | Design-Tokens und Layout |
| `netlify.toml` | Build-Befehl, Funktionsordner, Cache-Header |
| `netlify/functions/rezept-einreichen.mjs` | Nimmt neue Rezepte an und legt sie als Pull Request an (6.2) |
| `netlify/functions/einkauf.mjs` | Gibt mehrere geplante Rezepte als eine Seite für Bring! aus (7) |
| `naehrwerte.txt`, `naehrwerte_rezepte.json` | Nährwerte und Gewichte je Zutat, Besonderheiten je Rezept (5.7) |
| `recipes/*.md` | Die Rezepte |
| `entwuerfe/*.md` | Eingereichte Rezepte, nur in den Pull-Request-Branches, nie auf `main` |
| `.env.example`, `sync.sh` | Lokaler Sync-Komfort |

## 4. Format der Rezeptdateien

Siehe den separaten Skill `rezept-erstellen` — dort steht die vollständige
Spezifikation inklusive Vorlage, Beispiel und Checkliste. Kurzfassung:

```markdown
# Titel

Kategorie: Hauptspeise              # Hauptspeise|Vorspeise|Beilage|Backen|Snack|Dessert|Zutat
Portionen: 2
Quelle: Rezeptheft
Tags: Italienisch, Pasta
Zubereitungszeit: 30
Vorlauf: Teig 2 Tage vorher ansetzen    # optional, siehe unten
Dazu: Pizza-Soße, Brioche Burger Buns   # optional, verwandte Rezepte
Geräte: + Topf                          # optional, siehe unten

## 🛒 Zutaten      (Tabelle | Menge | Zutat |, optional Gruppen via **Name:**)
## 👨‍🍳 Zubereitung (nummerierte Liste, optional **Label:** je Schritt)
## 💡 Tipps        (Aufzählung)
## 📊 Nährwerte (pro 100 g, geschätzt)
```

**Vorlauf.** Nur eintragen, wenn mindestens eine Stunde Wartezeit nötig oder klar
empfohlen ist (Teig gehen lassen, marinieren, abtropfen), als kurzer Satz mit
Zeitpunkt. Steht unter dem Rezepttitel, im Essensplan, in der Auswahl und bei
den Vorschlägen. Kurze Ruhezeiten und freiwilliges Vorbereiten gehören nicht
hinein.

**Geräte.** `find_tools` in build.py erkennt sie am Text der Schritte (Liste
`TOOLS`), je Variante. Nur eintragen, wenn etwas fehlt oder nicht stimmt:
`Geräte: + Topf` ergänzt, `Geräte: Pfanne oder Grill` ersetzt die erkannten.

**Zubereitungsvarianten.** Hat ein Rezept mehrere Wege (vorbereiten oder
direkt kochen), bekommt jeder einen eigenen Abschnitt mit Namen nach dem
Doppelpunkt: `## 👨‍🍳 Zubereitung: Am Vortag vorbereiten` und
`## 👨‍🍳 Zubereitung: Am selben Tag`. Der erste ist die Standardansicht (und
das, was Bring! bekommt). Die Zutaten gelten für alle Varianten. Innerhalb
einer Variante gliedern `**Am Vortag:**` / `**Am Essenstag:**` die Schritte.
`build.py` liefert dann `stepVariants: [{name, stepGroups}]`; `stepGroups` ist
immer die erste Variante, sodass alles ohne Variantenkenntnis weiterläuft.
Mengen werden je Variante eingesetzt, Tags aus allen Varianten abgeleitet.

**Monsieur Cuisine.** Passt ein Rezept in die Küchenmaschine, bekommt es als
zweite Variante `## 👨‍🍳 Zubereitung: Monsieur Cuisine`. Vor den Schritten stehen
bei Bedarf `Höchstens: 4` (Portionen, in den Behälter passen 3 Liter; darüber
warnt die App), `Hinweis: …` und `Link: https://www.monsieur-cuisine.com/…` zum
geführten Rezept (nur diese Domain). Der Link steht nur in der Datei, die App
zeigt ihn nicht: Den Knopf „Rezept im Browser öffnen“ hat Marcel entfernen lassen,
und die App von Monsieur Cuisine nimmt keine Links an. Die
erste Variante heißt „Im Topf“ oder „In der Pfanne“. Kochzeiten ändern sich mit
der Portionszahl nicht.

**Passt dazu.** `Dazu:` nennt verwandte Rezepte mit ihrem Titel, durch Komma
getrennt (Titel mit Komma funktionieren, der Build setzt die Teile wieder
zusammen). Eine Richtung reicht – die Verknüpfung gilt in beide. Unbekannte
Titel meldet der Build als Hinweis. Eingetragen ist sie am „Grundrezept“
(Teig, Soße, Buns, Naan, Wedges), nicht an jedem Gericht.

**Menüs.** `Menü: Grillabend` (mehrere mit Semikolon) macht ein Rezept zum
Gang eines Menüs. Alle Rezepte mit demselben Namen bilden das Menü und sind
automatisch untereinander verknüpft – eine `Dazu:`-Zeile ist dafür nicht
nötig. Ein Menü mit nur einem Rezept meldet der Build. Aktuell:
Weihnachtsmenü, Grillabend, Italienischer Abend, Mezze-Abend. Eine
Schrittgruppe `**Nach dem Essen:**` (Tee, Kaffee) steht in „Zusammen kochen“ als
eigener Abschnitt am Schluss.

Die Felder `Schwierigkeitsgrad` und `Gesundheitswert` (Gesund / Ausgewogen /
Genussrezept, „Ernährung“ in der Seitenleiste) gab es früher, beide wurden auf
Wunsch entfernt. Ältere Dateien enthalten die Zeile `Gesundheitswert:` noch,
`build.py` ignoriert sie. Neue Rezepte bekommen sie nicht.

## 5. Was build.py macht — und warum

### 5.1 Mengen parsen

`parse_amount()` zerlegt „2 mittelgroße (~600 g)" in Präfix, Zahl, Bereich,
Einheit und Klammernotiz. Versteht Unicode-Brüche (`½`), Schrägstrich-Brüche
(`1/2`), gemischte (`1½`), Bereiche (`3–4 EL`) und Text vor der Zahl („Saft von
½–1").

**Learning:** `1/2` wurde anfangs als Bereich „1 bis 2" gelesen — beim
Hokkaido-Salat hätte das die vierfache Menge Paprikapulver ergeben. Deshalb
übersetzt `normalize_fractions()` Schrägstrich-Brüche vor dem Parsen in
Dezimalwerte, und `/` ist kein Bereichstrenner mehr.

### 5.2 Mengen im Fließtext (`annotate_steps`)

Das aufwendigste Stück. Es verknüpft Zutatenliste und Zubereitung, sodass in den
Schritten „**25 g Salz** hinzugeben" steht und beides mit dem Portionsregler
mitwächst. Zwei Fälle: Menge steht schon im Text (wird markiert) oder fehlt
(wird aus der Liste ergänzt, nur bei der ersten Erwähnung im Rezept).

Die Regeln darin sind allesamt Antworten auf echte Fehler:

| Regel | Ausgelöst durch |
| --- | --- |
| Richtungsabhängiger Wortvergleich: `Salz`→`Meersalz` ja, `Pizza`→`Pizza-Soße` nein | „eine 2 EL Pizza formen" |
| Beim Einsetzen zusätzlich: `Salzwasser` meint nicht die Zutat `Wasser` | „in kochendem ½ Glas Salzwasser garen" |
| Gleiche Zutat mehrfach in der Liste → zweite Erwähnung bekommt zweiten Eintrag | Sojasauce steht dreimal, nur die erste wurde gefunden |
| Mehrere *verschiedene* Treffer → gar keine Menge | „Tofu" bei Natur- und Räuchertofu |
| Voller Name schlägt Kurzform | „Paprika edelsüß" vs. Paprikaschote |
| Innerhalb eines erkannten Namens nicht erneut zuordnen | „passierte 1 Handvoll Tomaten" |
| Beschreibende Wörter zählen nicht als Zutat (nur das Grundwort) | „1 EL Crispy Reis als Basis" |
| Keine Einfügung an Bindestrichen | „Kokos-1–2 TL Sriracha-Sauce" |
| Einheit schon im Satz → keine Verdopplung, mit Wortgrenze geprüft | „einem Spritzer 1 Spritzer Zitronensaft"; ohne Wortgrenze verschwand „15 **g** Olivenöl" wegen „**g**emeinsam" |
| Mengen pro Stück (`à`, `je`, `pro`, `Patties`, …) skalieren nicht | „125 g große Patties" wurde zu 250 g |
| Zeiten, Temperaturen, Stufen bleiben unberührt | Einheitenliste `UNIT_RE` enthält bewusst kein `Minuten`, `°C`, `cm` |

Ergebnis heute: 771 verknüpfte Mengen über 84 Rezepte, ohne bekannte Fehlzuordnung.

**Hervorheben ohne Menge (Schritt 2c):** Jede weitere Nennung einer Zutat wird
markiert, auch ohne Menge – optionale Zutaten, „nach Bedarf“, zweite
Erwähnungen, mehrdeutige Treffer. Dafür gibt es eigene Suchwörter
(`mention_tokens`), die Sammelzeilen wie „Salz, Pfeffer, Chili“ zerlegen und
kurze Wörter (Öl, Ei) behalten. Für das Einsetzen von Mengen bleiben sie tabu.
Regeln in `mention_hit`: nur großgeschriebene Wörter (sonst wären „salzen“,
„pfeffern“, „garnieren“ Zutaten), kurze Wörter nur exakt (sonst trifft „In“ den
Rotwein), Sammelwörter wie „Sauce“ oder „Füllung“ nur exakt (sonst wird „in die
Sauce geben“ zur Worcestershiresauce).

Im Frontend werden **Menge und Zutat gemeinsam** hervorgehoben — gleiche Schrift
wie der Fließtext, fett (im Kochmodus in Grün). Das war eine bewusste Abkehr
von der früheren Mono-Schrift: Beim Kochen sucht das Auge beides zusammen.

**Jede Nennung einer Zutat ist hervorgehoben** (ausdrückliche Vorgabe). Weicht das Wort im Schritt von der Liste ab, helfen `PIECE_RE` (Avocadohälften, Basilikumblätter, Knoblauchzehen) und `SAME_THING` (Zitrone und Zitronensaft, Muskatnuss und Muskat). Nicht hervorgehoben wird, was im Rezept erst entsteht (Hefewasser, Joghurtsauce) oder nicht in der Liste steht. Ergänzte Mengen stehen vor dem Eigenschaftswort.

### 5.3 Tags (`derive_tags`)

14 Tags, abgeleitet aus Titel, Zutaten, Schritten und Tipps. Jede Regel legt
fest, **wo** gesucht wird — Gerichttyp im Titel/den Zutaten, Zubereitungsart in
den Schritten, Vorkoch-Hinweise in den Tipps. Küchenrichtungen verlangen zwei
Treffer.

**Learnings:**
- Ohne Feldbegrenzung wurde aus dem Tipp „schmeckt auch auf Brot" ein Brotrezept.
- Ohne Wortgrenzen traf „bun" das Wort „**Bun**tes Ofengemüse".
- `Vegetarisch` wurde gestrichen: Die Sammlung ist durchgehend fleischlos, der
  Tag träfe alle 50 Rezepte und filtert damit nichts. `Vegan` prüft stattdessen
  das Grundwort jeder Zutat — erkennt Magerquark als tierisch, Erdnussbutter
  trotz des Namens als pflanzlich (Ausnahmeliste `VEGAN_ANYWAY`).
- `Meal Prep` gilt nicht für die Kategorie `Zutat`: Dass ein Pesto haltbar ist,
  sagt nichts über Vorkochen einer Mahlzeit.
- `BBQ` ist kein Grillsignal (BBQ-Sauce im Ofen), `EARL`/`FAT TONY` wurden mit
  den Gerätemarken entfernt und durch Gasgrill, Grillrost, Räucherbox ersetzt.

**Wichtig:** Manuelle `Tags:`-Zeilen in den Dateien gewinnen gegen die
Automatik. Nach einer Regeländerung müssen die Zeilen neu erzeugt werden, sonst
passiert scheinbar nichts. Das ist schon zweimal passiert.

### 5.4 Frische Zutaten (`fresh_ingredients`)

Grundlage für „Passt dazu“ in der Auswahl des Essensplans. **Whitelist** statt Ausschlussliste:
Nur was in `FRESH_INGREDIENTS` steht, gilt als schnell verderblich — Mehl,
Nudeln, Kichererbsen, Gewürze und Konserven müssen deshalb nirgends aufgezählt
werden. Links steht ein gemeinsamer Name, damit Kirschtomaten, Cherrytomaten und
Rispentomaten zusammenfinden. `PRESERVED` zieht Treffer wieder ab, bei denen ein
Zusatz die Haltbarkeit ändert (getrocknete Tomaten, TK-Edamame, Tomatenmark,
Paprikapulver, Gewürzgurken, Kokosmilch).

**Bewusst nicht enthalten:** Zwiebel, Knoblauch, Möhre, Kürbis, Kartoffel,
Süßkartoffel. Sie halten Wochen und würden fast jedes Rezept mit fast jedem
verbinden — die Vorschläge wären beliebig.

**Learnings:** „Bio-Zitronen" wurde nicht erkannt, weil der Plural fehlte
(jede Endung wird jetzt einzeln geprüft). Und „Parmesan, fein gerieben" galt als
Ei, weil das Kürzel „ei" in „f**ei**n" traf — Stichwörter unter vier Zeichen
werden nur noch exakt verglichen.

### 5.5 Validierung

`build.py` meldet fehlende Angaben, unbekannte Kategorien und nicht skalierbare
Mengen. Die Hinweise brechen den Build **nicht** ab; `--strict` erzwingt einen
Abbruch. Aktuell ist kein Hinweis offen.

### 5.6 Cache-Hashes (`stamp_assets`)

Hängt an CSS, JS und Daten einen Inhalts-Hash als `?v=...` und trägt ihn in
`index.html` ein.

**Warum:** Netlify liefert HTML immer frisch, Assets aber gecacht. Ohne Hash
bleibt die URL bei jedem Deploy gleich — ein Gerät bekam neues HTML und behielt
die alte `app.js`, die nach inzwischen entfernten Elementen suchte, mit einem
Fehler abbrach und eine leere Rezeptliste hinterließ. Cache-Leeren im Browser
half nicht, weil der Tab aus der Sitzung wiederhergestellt wurde. Genau dieser
Fall ist auf einem Pixel 9 aufgetreten und war von außen nicht als Cache-Problem
erkennbar.

### 5.7 Nährwerte aus den Zutaten (`compute_nutrition`)

Alle Nährwerte **berechnet der Build aus der Zutatenliste** (Vorgabe von Marcel),
nicht mehr die Tabelle in der Rezeptdatei. Angezeigt und sortiert wird pro 100 g
fertiges Gericht, darunter steht der Wert je Portion.

- `naehrwerte.txt`: Werte je 100 g und Gewicht je Einheit für jede Zutat. Die
  erste passende Zeile gilt, Genaueres steht deshalb weiter oben.
- `naehrwerte_rezepte.json`: nur, was nicht in der Zutatenliste steht –
  aufgenommenes Kochwasser, Garverlust, Teig aus einem anderen Rezept, Brötchen
  statt Portion. Kochwasser und Garverlust ändern nur den Wert je 100 g, nicht
  die Kalorien je Portion.
- „nach Bedarf“ und „etwas“ zählen mit einer üblichen Menge je Portion (`?` in
  der Tabelle). „Dazu“-Rezepte zählen nicht mit.
- Neues Rezept: Meldet der Build „Nährwerte nicht berechnet“, fehlt die Zutat
  oder ihre Einheit in `naehrwerte.txt`. Bis dahin gilt die Tabelle der Datei.
- Rechenweg je Rezept ansehen: `python build.py --naehrwerte`.

## 6. Das Frontend

Ein einziges IIFE in `app.js`, kein Framework, kein Build-Schritt. Zustand in
einem `state`-Objekt, alles rendert aus `RECIPES`.

### Funktionen

- **Suche** über Titel, Kategorie, Tags, Zutaten, Schritte, Tipps. Mehrere
  Wörter grenzen ein. Treffer sind nach Relevanz sortiert (Titel vor Tag vor
  Zutat vor Fließtext), das Suchwort ist markiert, und jede Karte nennt, wo es
  vorkommt („Zutat: veganer Feta“). Auf dem Handy öffnet die Lupe unten rechts
  das Feld am oberen Rand – so verdeckt die Tastatur weder Feld noch Treffer.
  Am Computer steht es immer in der Leiste. Trefferzahl und Leeren-Knopf
  stehen im Feld. Ganze Wörter zählen mehr als Wortteile („kartoffel“ bringt
  erst Kartoffeln, dann Süßkartoffeln). Kleine Synonymliste `SYNONYMS`
  (Nudeln/Pasta/Ravioli, Soße/Sauce …) – bewusst kurz, jeder Eintrag erweitert
  die Treffer. Ohne Treffer schlägt die App ein Wort der Sammlung mit einem
  Buchstaben Abstand vor („Meintest du Zucchini?“). Der erste Buchstabe muss
  stimmen, sonst wurde aus „Gäste“ „Paste“.
  **„ohne Aubergine“** schließt Rezepte mit dieser Zutat aus (nur
  Zutatenliste, Wortanfang/-ende; Sonderfälle in `NOT_ALSO`/`NOT_EXCEPT`, z. B.
  Käse → Feta, Halloumi …). Eine Zeile sagt, wie viele Rezepte ausgeblendet
  sind oder dass das Wort in keiner Zutatenliste steht. Das ist keine
  Allergenprüfung. Enthält kein Rezept alle Wörter, erscheinen die besten
  Teiltreffer mit „es fehlt: Tofu“ (`nearMisses`). Füllwörter (mit, und, für …)
  werden übergangen. Vorgabe: Die Suche darf nicht langsamer werden – Zutaten
  und Titel werden deshalb einmal beim Start in Wörter zerlegt.
  **Zuletzt angesehen**: Beim Antippen der leeren Suche stehen die letzten fünf
  geöffneten Rezepte oben (`gesehen.v1`, nur auf diesem Gerät).
- **Filter** als Auswahl von unten (`<dialog id="filter">`, am Computer rechts
  oben): Kategorie, Art, Zeit, Sortierung, je zuerst die häufigsten Werte und
  dahinter „Alle N“. Der Filterknopf zeigt die Zahl aktiver Filter, über der
  Liste stehen sie als lösbare Chips. „Zurücksetzen“ lässt den Suchtext stehen.
- **Sortierung** A–Z, Zeit, Kalorien (pro 100 g), Anzahl Zutaten, „Lange nicht
  gekocht“ (vor mindestens zwei Wochen Gekochtes, Ältestes zuerst; dann nie
  Gekochtes; zuletzt gerade erst Gekochtes), „Beste Bewertung“ (nur angemeldet;
  Unbewertetes am Ende)
- **Rezeptansicht** als eigene Seite mit Adresse (`#/r/<id>`). Reihenfolge nach
  Wert: Bild und Name, Zutaten, Schritte. Tipps, Nährwerte, Bewertung, Menüs,
  „Passt dazu“ und „Änderung vorschlagen“ sind zugeklappt. Unten schweben
  „Einplanen“ und der Hauptknopf „Kochen starten“, Bring! und Teilen stehen
  hinter den drei Punkten.
- **Zubereitung wählen**: Bei Rezepten mit Varianten steht über den Schritten
  ein Umschalter („Am Vortag vorbereiten“ / „Am selben Tag“). Gewählte
  Variante gehört zum Fortschritt (`progress`), ein Wechsel löscht die Haken
  der Schritte, Kochmodus zählt die aktive Variante. Die Suche kennt alle.
- **Passt dazu** unter den Schritten, zugeklappt: Links mit Bild zu verwandten Rezepten (Menü, Teig ↔ Pasta,
  Soße ↔ Pizza, Buns ↔ Burger). Zurück-Geste führt zum vorherigen Rezept,
  dessen Fortschritt bleibt erhalten.
- **Menüs planen**: Gehört ein Rezept zu einem Menü, steht unter den
  Schritten „Menü: Grillabend“ mit „Ganzes Menü einplanen“ (bzw. „Rest
  einplanen“; ist alles geplant: „Menü aus dem Plan nehmen“)
  und „Menü kochen“. Das betrifft nur die Mahlzeit dieses Menüs: Ein Rezept in
  zwei Menüs gilt nur dort als geplant, wo es ausgewählt wurde. Mehr in 6.1.
- **Zusammen kochen**: alle Gerichte als ein Ablauf. Zuerst eine Übersicht
  (Gerichte, Portionen, Zutaten, Ablauf), dann ein Schritt je Ansicht; **jeder
  Schritt nennt sein Gericht mit Bild** (Vorgabe). Für eine
  geplante Mahlzeit (`#/k/<id>`, „Kochen starten“ im Plan) oder ein Menü, das
  nicht geplant ist (`#/m/<Menüname>`, „Menü kochen“ im Rezept). Gerichte sind
  Schalter; jedes hat seine **eigene Portionszahl** (Regler bei den Zutaten,
  oben „Portionen für alle“). Bei einer geplanten Mahlzeit sind es dieselben
  Zahlen wie im Plan. „Mit Vortag / Alles am selben Tag“ wählt bei Rezepten mit
  Varianten die passende.
  Reihenfolge: erst „Vorbereiten“ bzw. „Am Vortag“ (Gruppen „Am Vortag“ und
  frühe „Tag N“, früheste zuerst), dann der Essenstag **verschachtelt**
  (`scheduleDay` in app.js): Jeder Schritt bekommt grob Arbeitszeit (aus
  Textlänge + Zeiten neben „braten, kneten, rühren, grillen …“) und
  Wartezeit (übrige Zeiten: backen, köcheln, ruhen, vorheizen, kühlen; „einige
  Stunden/über Nacht“ = 3 Std.). Während ein Gang wartet, geht es mit dem
  nächsten weiter; endet die Wartezeit, kommt er zuerst wieder dran. Was
  warten kann (Dessert, Snack, Backen) startet sofort, warme Gänge so spät,
  dass sie etwa mit dem längsten fertig werden. Angezeigt: „Beginnen ca. …
  vor dem Essen“, Uhrzeit ab Start je Abschnitt, „währenddessen/weiter“,
  „läuft ca. …“, Pausen und Hinweise. Grill wird nur einmal vorgeheizt.
  **Es gibt genau einen Backofen**: Temperatur je Gang aus dem Rezepttext
  (Umluft ≈ +20 °C, alle Varianten durchsucht). Liegen zwei Gänge höchstens
  20 °C auseinander (oder einer hat keine Angabe), teilen sie den Ofen auf zwei
  Schienen; das Vorheizen entfällt („Der Ofen ist schon heiß …“). Sonst
  wartet der zweite Gang, bis der Ofen frei ist („Den Ofen jetzt auf …
  umstellen“). Als Ofenzeit zählt nur, was im Ofen gart, nicht Ruhen danach.
  Kurze Gerichte (bis 25 Min.), deren letzter Schritt „sofort servieren“ sagt,
  kommen ganz zum Schluss und am Stück.
  Alles Schätzung; Zeiten in Rezepten verbessern den Plan direkt.
  Zutaten je Gericht zugeklappt, „Reihenfolge beim Servieren“ am Ende. Haken und Timer wie im Rezept; Fortschritt gilt
  für die Sitzung. „Ganzes Rezept öffnen“ führt mit Zurück in den Ablauf.
- Der Rezeptkopf ist bewusst knapp: unter dem Titel nur Zeit, kcal pro 100 g
  und angemeldet die Bewertung,
  **keine** Portionen-/Zutaten-/kcal-Kacheln und **keine Tags** (die stehen im
  Filter); die **Quelle** steht ganz unten.
- **Teilen** über das Teilen-Menü des Handys, sonst Link in die Zwischenablage
- **Portionsregler**, der Zutatenliste *und* Fließtext live umrechnet.
  Umgerechnete Mengen werden auf halbe Einheiten gerundet (`roundHalf`; unter
  einer halben bleiben ¼ und ⅛, g/ml wie bisher). Unveränderte Mengen stehen
  so da wie im Rezept.
- **Kochmodus** (`renderCookScreen`, für ein Rezept und für mehrere Gerichte):
  **ein Schritt je Ansicht**, darunter „Danach“ als Vorschau. „Weiter“ hakt ab,
  zurück nimmt den Haken weg. Zeiten haben einen eigenen Startknopf, die Zutaten
  öffnen sich darüber. Lange Schritte (über 150, mit Gericht über 110 Zeichen)
  stehen kleiner. Vor dem ersten Schritt kommt eine eigene Seite „Du brauchst“
  mit den Geräten, bei mehreren Gerichten für alle. Ohne Geräte entfällt sie. Am Computer blättern die Pfeiltasten. Display bleibt an (Wake Lock).
  Haken, Portionen und Kochmodus bleiben pro Rezept für die Sitzung erhalten
  (`progress`), wer zwischendurch ein anderes Rezept ansieht, verliert nichts.
- **Begriffe erklären**: Kochbegriffe und weniger bekannte Zutaten in den
  Schritten sind gepunktet unterstrichen, Antippen zeigt eine kurze Erklärung
  (`TERMS` in app.js). Je Seite nur die erste Stelle. Neue Einträge nur für
  Begriffe, die in den Rezepten wirklich vorkommen.
- **Bring!-Import** je Rezept
- **Änderungsvorschlag** je Rezept, landet als Datei im Repository (6.3)
- **Essensplan** als eigener Bereich (`#/plan`), siehe 6.1

### 6.1 Essensplan

Eigener Bereich neben der Rezeptliste, erreichbar über die
schwebende Leiste (Handy unten, Computer oben), eigene Adresse
`#/plan`.

Geplant werden **Mahlzeiten**: ein bis neun Gerichte, die zusammen eingekauft
und gekocht werden. Zuerst fürs Handy gestaltet, alle Bedienelemente mindestens
44 px hoch. **Klare Formulierungen, keine Metaphern** (ausdrückliche Vorgabe:
kein „Tisch decken“, „gegessen“ und Ähnliches).

- **Ablauf**: alle Mahlzeiten untereinander, nach Tagen gegliedert (Gestern,
  Heute, Morgen, Wochentag, ab einer Woche mit Datum), am Ende „Ohne Tag“.
  Hervorgehoben ist nur die nächste. Hat noch keine Mahlzeit einen Tag, heißen
  die Gruppen „Als Nächstes“ und „Danach“. Vergangene, nicht als gekocht
  markierte Mahlzeiten bleiben unter ihrem Tag stehen (`schedule`, `renderPlan`).
- **Der Tag ist freiwillig** (`m.day`, Datum wie `2027-01-04`, oder fehlt).
  Entscheidung vom Januar 2027, sie ersetzt die frühere Vorgabe „kein Datum, keine
  Wochentage“. Nie verlangen und nicht von selbst setzen. Wählbar auf der Seite
  der Mahlzeit und direkt nach dem Einplanen über „Tag wählen“, 14 Tage voraus.
- **Freie Tage:** Sobald eine Mahlzeit einen Tag hat, zeigt der Plan die nächsten
  sieben Tage vollständig, danach bis zur letzten Mahlzeit. Antippen eines freien
  Tags öffnet die Auswahl und plant für diesen Tag.
- **Verschieben** am Griff (zwei Striche): ziehen auf einen anderen Tag, nach
  „Ohne Tag“ oder innerhalb eines Tages (`startDrag`, `moveMeal`). Antippen
  öffnet die Tage, Pfeiltasten verschieben tageweise, Escape bricht ab. Nur der
  Griff sperrt das Scrollen. Alles mit Rückgängig.
- **Vorbereitung**: Aus „Vorlauf:“ der Rezeptdatei liest `leadParts`, wie viele Tage
  vorher etwas ansteht („2 Tage vorher“, „am Vortag“, „am Vorabend“). Hat die
  Mahlzeit einen Tag, steht die Aufgabe als eigener Eintrag zum Abhaken am
  richtigen Tag, verspätet unter „Heute“ mit „möglichst sofort“. Abgehaktes
  steht in `m.done` (Rezept-IDs). Ohne Tag bleibt es beim Hinweis.
- **Mahlzeit** (`#/plan/mahlzeit/<id>`, antippen im Plan): Tag, Gerichte mit
  Portionen, Vorbereitung; hinter den drei Punkten „Gerichte ändern“, „Als Menü
  speichern“, „Aus dem Plan entfernen“, ohne Tage auch „Als Nächstes kochen“.
  „Portionen für alle“ setzt alle zugleich; bei verschiedenen Zahlen steht dort
  „–“, der erste Tipp vereinheitlicht auf die häufigste (mit Rückgängig).
- **Hauptknopf** mit dem nächsten Schritt: „Zutaten an Bring! senden“ → „Kochen
  starten“ → „Als gekocht markieren“; darunter die Alternative („Direkt kochen“,
  „Nochmal an Bring! senden“, „Weiterkochen“). Mahlzeiten ohne Rezept: „Als
  erledigt markieren“. Ein einzelnes Rezept öffnet sich im Kochmodus, mehrere in
  „Zusammen kochen“. Dass wirklich importiert wurde, weiß die App nicht; der
  Schritt gilt ab dem Antippen.
- **Für mehrere Mahlzeiten einkaufen**: ab zwei nicht gesendeten Mahlzeiten.
  Vorausgewählt sind die mit Tag, gibt es keine, alle.
- **Auswahl** (`#/plan/auswahl`, „+ Planen“ und „Gerichte ändern“): Suche in
  Titeln und Zutaten, ganze Menüs, Gerichte nach Kategorie. Was nicht in der
  Sammlung ist, wird als freier Text eingetragen. Unten steht die Auswahl als
  kleine Bilder, antippen entfernt. Verlassen (auch per Zurück-Geste) verwirft
  sie, mit Rückgängig. In den letzten zwei Wochen Gekochtes trägt den Hinweis
  „vor 5 Tagen gekocht“. Kommt beim Ändern ein Rezept dazu, beginnt die Mahlzeit
  wieder beim Einkaufen.
- **Passt dazu** in der Auswahl: bis zu zwölf Rezepte, die dieselben schnell
  verderblichen Zutaten nutzen wie Auswahl und Plan (`freshHits`).
- **Einplanen im Rezept** nimmt die dort eingestellten Portionen. Ist schon
  etwas geplant, fragt die App: eigene Mahlzeit oder zu einer vorhandenen.
  „Im Essensplan ✓“ öffnet dieselbe Frage samt Entfernen. In der Rezeptliste
  tragen geplante Rezepte ein kleines „geplant“ am Titel.
- **Bewertung** nur mit Anmeldung, in drei Stufen (Sehr gut / Gut / Solide), jede
  Person für sich, ein zweiter Tipp nimmt sie zurück. Abgeben unter dem Rezept
  („Bewertung und Planung“) und direkt nach „Als gekocht markieren“. Unter dem
  Rezept steht auch die Bewertung der anderen im Haushalt. Schlüssel
  `<rezept-id>|<E-Mail>`.
- **In automatische Vorschläge aufnehmen** (Ja/Nein, `plan.auto`), ebenfalls unter
  dem Rezept und nur mit Anmeldung, gilt für den Haushalt. Ohne Angabe: Nein.
- **Plan vorschlagen lassen** (`#/plan/vorschlag`, nur mit Anmeldung): Zahl der
  Mahlzeiten, Personen und „Egal“ oder „Eher leicht“ (Kalorien je Portion, ohne
  Angabe geschätzt). Verwendet **nur freigegebene Gerichte** (ausdrückliche
  Vorgabe), jedes wird eine eigene Mahlzeit. `suggestScore` bevorzugt gut
  Bewertetes, lange nicht Gekochtes, unterschiedliche Arten und gleiche frische
  Zutaten; in den letzten 14 Tagen Gekochtes kommt nur, wenn sonst nichts übrig
  ist. „Tauschen“ ersetzt ein einzelnes Gericht. Erst „Einplanen“ ändert den Plan.
  Mit „Auf freie Tage“ (voreingestellt, abschaltbar) bekommt jeder Vorschlag den
  nächsten Tag ohne Mahlzeit, ab 17 Uhr erst ab morgen. Montag bis Freitag kommen
  eher schnelle Gerichte, am Wochenende dürfen sie dauern; reicht die Zeit für
  die Vorbereitung nicht, wird das Gericht gemieden.
- **Gerichte freigeben** (`#/plan/freigabe`): alle Rezepte nach Kategorie zum
  Ankreuzen, gleiche Einstellung wie unter dem Rezept.
- **Vorhandene Zutaten** (`#/plan/vorrat`, erster Knopf im Konto, auch ohne
  Anmeldung): ausgewählte Zutaten kommen nicht auf die Einkaufsliste
  (`plan.home`), auch nicht bei „In Bring! öffnen“ im Rezept. Auswahl und
  Zuordnung stehen in `PANTRY` in build.py; jede Zutat bekommt dort `home`. In
  der Adresse der Einkaufsseite steht dann `~ohne_salz_pfeffer`. Von „Salz und
  Pfeffer“ bleibt übrig, was nicht im Haus ist.
- **Eigene Menüs**: „Als Menü speichern“ bei jeder Mahlzeit ab zwei Rezepten, auch
  bei schon gekochten. Gespeichert werden Rezepte und Portionen, keine freien
  Texte. Eigene Menüs stehen in der Auswahl zuerst und verhalten sich überall wie
  die festen. Umbenennen und Löschen: „Eigene Menüs verwalten“ in der Auswahl.
  Mahlzeiten verweisen über den Namen auf ihr Menü (`set`). Feste Menüs aus den
  Rezeptdateien (`MENUS`) lassen sich in der App nicht ändern; alle zusammen
  liefert `allMenus`.
- **Nach „Als gekocht markieren“** erscheint ein Hinweis mit *Rückgängig* und
  *Verbesserung melden* (öffnet das Vorschlagsformular aus 6.3). Ausdrücklich
  nur für Fehler und Verbesserungen, nicht für „gerne wieder“. Sind alle Gerichte
  der Mahlzeit bewertet, verschwindet er von selbst.
- **Noch nicht bewertet** (`unratedSection`, zugeklappt im Plan, nur mit
  Anmeldung): in den letzten 60 Tagen gekochte Gerichte ohne eigene Bewertung,
  fünf auf einmal. Bewertetes verschwindet, mit Rückgängig.
- **Zuletzt gekocht**: die letzten fünf Mahlzeiten, auf Wunsch alle, mit
  „Erneut planen“. Der Zeitpunkt steht auch im Rezeptkopf und in der Sortierung
  „Lange nicht gekocht“, immer relativ („vor 3 Wochen“). Eigener Speicher
  `gekocht.v1` (`{rezept-id: Zeitpunkt}`), damit er das Entfernen übersteht.
- Entfernen geht ohne Rückfrage, dafür mit *Rückgängig* in einer Meldung.

**Speicherort:** `localStorage`, Schlüssel `essensplan.v2`, Struktur
`{meals: [{id, set?, step, items: [{id, t, n?}]}], past: [{…, at}], menus: [{id,
set, step: 0, items}], ratings: {"rezept|person": 1–3}, auto: {rezept: 1}, home: {zutat: 1}}` (`set` =
Menüname, `t` = Titel, `n` = Portionen, freie Texte mit der id `frei:…`). Die
flache Liste `essensplan.v1` wird beim ersten Öffnen einmal übernommen
(`fromOldPlan`) und bleibt unverändert liegen. Ohne Anmeldung bleibt der
Plan auf dem Gerät, mit Anmeldung siehe „Konto“.

**Konto und gemeinsamer Plan** (Supabase, seit Dezember 2026). Freiwillig; die
Rezepte bleiben ohne Anmeldung lesbar. Ein Konto gehört zu genau einem
Haushalt, ein Haushalt hat genau einen Plan samt „Zuletzt gekocht“, eigenen Menüs
und Bewertungen. Alles liegt in einem JSON-Feld (`plans.data`), neue Felder
brauchen deshalb keine Änderung an der Datenbank, aber einen Eintrag in
`cleanState`, `mergeStates` und `joinStates`. Noch offene ältere App-Fassungen
speichern ohne die neuen Felder; `syncPlan` ergänzt sie dann aus dem letzten Stand.

- **Einrichtung:** `supabase/schema.sql` im SQL Editor ausführen, Adresse und
  öffentlichen Schlüssel (`sb_publishable_…`) in `public/assets/config.js`
  eintragen. Solange dort nichts steht, zeigt die App keine Anmeldung. **Nie**
  einen geheimen Schlüssel eintragen, die Datei ist öffentlich.
- **Konten nur durch Marcel**, im Supabase-Dashboard unter Authentication →
  Users mit „Auto Confirm“. Die freie Registrierung muss abgeschaltet sein. So
  braucht es keinen Mailversand. Ein vergessenes Passwort setzt Marcel dort neu;
  ändern kann es jede Person selbst.
- **Haushalt:** Beim ersten Anmelden entsteht ein eigener. Mit dem Code aus dem
  Konto einer anderen Person tritt man ihrem bei, die eigenen Mahlzeiten kommen
  dazu.
- **Abgleich** (`syncPlan`): Gespeichert wird immer zuerst auf dem Gerät, dann
  auf dem Server; ohne Verbindung wird es nachgeholt. Neues holt die App beim
  Öffnen und alle 20 Sekunden, solange sie sichtbar ist. Gleichzeitige
  Änderungen werden je Mahlzeit zusammengeführt (`mergeStates`); ändern zwei
  dieselbe Mahlzeit, gilt die zuletzt übertragene.
- **Schutz:** Jedes Konto erreicht nur den Plan des eigenen Haushalts (Row Level
  Security). Daten vom Server laufen durch `cleanState`.
- **Erinnerung an Vorbereitung** (im Konto, je Gerät, mit Uhrzeit): Die Funktion
  `netlify/functions/erinnerung.mjs` läuft stündlich, holt fällige Geräte aus
  Supabase und schickt eine Push-Nachricht, wenn heute oder verspätet etwas
  vorzubereiten ist. Nur für Mahlzeiten mit Tag, höchstens einmal täglich. Die
  Regeln in `tasksFor` müssen zu `leadParts` und `preps` in app.js passen. Auf dem
  iPhone nur mit der App auf dem Home-Bildschirm. Der Service Worker zeigt die
  Nachricht nur an und speichert weiterhin nichts zwischen.
  Einrichtung, einmalig und in dieser Reihenfolge:
  1. `node werkzeuge/erinnerung-einrichten.mjs` trägt den öffentlichen Schlüssel
     und die Prüfsumme ein; der geheime liegt danach in der Zwischenablage.
  2. Bei Netlify als Umgebungsvariable `ERINNERUNG_KEY` einfügen. Nie ins
     Repository, nie in einen Chat.
  3. `supabase/erinnerung.sql` im SQL Editor ausführen.
  4. Änderungen pushen. Solange `push` in config.js leer ist, zeigt die App die
     Einstellung nicht.
- **Timer** stehen in `timer.v1` und überstehen das Neuladen, auch angehalten.
  Abgelaufene bleiben zwei Stunden als „Fertig“ sichtbar. „+1 Min.“ verlängert
  laufende, angehaltene und abgelaufene. Der übrige
  Kochfortschritt wird bewusst nicht gespeichert.
- **Pause:** Kostenlose Supabase-Projekte pausieren bei geringer Nutzung über
  sieben Tage. Der Plan bleibt dann auf den Geräten nutzbar; im Dashboard wieder
  starten.
- Bewusst **nicht** gewünscht: eigene Notizen am Rezept.

**Namen im Code:** Daten `plan`, Zeichnen `renderPlan` / `renderPick`,
Änderungen mit Rückgängig über `changePlan`, Rückfragen über `ask`. `renderMenu`
aktualisiert Zähler und die sichtbare Ansicht. 

### 6.2 Neue Rezepte aus der App

Über die drei Punkte oben rechts, „Rezept einreichen“ (`#/neu`), kann jeder mit dem
Zugangscode ein Rezept einreichen. Der Weg im Sheet (`newStep`):

1. **Zugangscode** – kommt zuerst und wird sofort geprüft (`action: "check"`),
   damit niemand ein ganzes Rezept tippt und erst beim Absenden scheitert.
   Ein geprüfter Code wird gemerkt, beim nächsten Mal entfällt der Schritt.
   Ändert sich der Code, fragt die App beim Absenden neu – das Eingetippte
   bleibt erhalten (`formDraft`).
2. **Auswahl:** „Aus dem Netz übernehmen“, „Foto hochladen“ oder „Selbst
   aufschreiben“. Instagram wird dort bewusst nicht als Beispiel genannt, weil
   es nur über eingefügten Text geht.
3. **Aus dem Netz:** Link einfügen, die Funktion holt die Seite
   (`action: "import"`) und liest das schema.org-Rezept (Titel, Portionen,
   Zeit, Zutaten, Schritte, Kategorie geraten). Pinterest: über den Link des
   Pins zur Originalseite. Ergebnis landet vorausgefüllt im Formular.
   Getestet: Bianca Zapatka, Chefkoch, lecker.de, utopia.de, essenrezept.de
   klappen; Pins ohne Originallink und Seiten ohne Rezeptdaten nicht.
   **Zwei Ausweichwege (Dezember 2026):**
   - *Gesperrte Seiten:* Manche Shops hinter Cloudflare (z. B. knuspr.de)
     zeigen Anfragen aus Rechenzentren nur eine Prüfseite („Just a
     moment…“). Vom Handy und vom eigenen Rechner aus geht die Seite – das
     Problem tritt nur auf Netlify auf und ist lokal nicht zu sehen. Die
     Funktion erkennt solche Antworten (`Blocked`) und nimmt dann den
     letzten Stand aus dem Internet Archive. Gibt es keinen, meldet die App
     „… lässt die App nicht auf die Seite“ und bietet Rezepttext einfügen an.
   - *Rezept nur als Fließtext:* Blogs ohne Rezeptdaten (z. B. der
     Shopify-Blog taemptaestic.de) – `recipeFromArticle` sucht im
     Artikeltext (schema.org `articleBody`, sonst `<article>`) „Zutaten“ bzw.
     die Liste davor und „Zubereitung“, trennt zusammengeklebte nummerierte
     Schritte und hört bei Schlusssätzen („Guten Appetit“, „Viel Spaß“) oder
     Seitenresten auf. Die App weist dann darauf hin, genauer zu prüfen.
   Instagram, TikTok, Facebook und alles ohne lesbare Daten führen zu
   **„Rezepttext einfügen“**: Titel, Kategorie und ein freies Textfeld, die
   Quelle ist schon eingetragen. Zerlegt wird der Text erst im Chat.
4. **Selbst aufschreiben:** Titel, Kategorie, Portionen, Minuten, Zutaten
   (eine pro Zeile), Schritte (einer pro Zeile), optional Tipps.
5. **Foto hochladen:** Titel, Kategorie, bis zu 4 Fotos (auf dem Handy auch
   direkt mit der Kamera). Die App verkleinert sie vor dem Senden auf 1600 px
   (JPEG), weil Netlify-Funktionen höchstens 6 MB je Aufruf annehmen. Die
   Funktion legt sie als `entwuerfe/<id>-foto-N.jpg` in den Branch; im Chat
   werden sie abgetippt und danach mit dem Entwurf gelöscht. Auf dem Gerät
   bleibt nur eine kleine Vorschau. Scheitert das Senden, bleibt das Formular
   offen (volle Fotos passen nicht in den Gerätespeicher).
   Alle Wege enden mit Quelle, Anmerkung, Name und „Einreichen“.

**Ablauf (Vorgabe von Marcel):**
1. Die Funktion `/api/rezept-einreichen` legt einen Branch `entwurf/<id>-<zeit>`
   an, darin `entwuerfe/<id>.md` **genau so wie eingereicht**, und öffnet einen
   Pull Request „Neues Rezept: …“ mit Checkliste.
2. Auf dem einreichenden Gerät steht das Rezept als **Entwurf** über der Liste
   (`localStorage`, Schlüssel `entwuerfe.v1`; Zugangscode und Name werden
   gemerkt). Kam die Einreichung nicht an, heißt es „Nicht gesendet“ und lässt
   sich erneut senden. Entwürfe werden in der Suche und über die Kategorie
   gefunden; sind Tags oder Zeit gefiltert, bleiben sie weg (die haben sie
   noch nicht).
3. **Überarbeitet wird im Chat, nicht per API.** Branch auschecken, Entwurf in
   das Rezeptformat bringen (Zutatentabelle, Mengen in den Schritten,
   Tags, Nährwerte), nach `recipes/` verschieben, Entwurf und Fotos löschen,
   `build.py` laufen lassen.
4. **Für jedes neue Rezept einen neuen Gemini-Bildprompt erstellen** und
   Marcel geben (Vorlage unten). Das Bild kommt als `public/bilder/<id>.jpg`.
5. **Freigabe durch Marcel**, dann Merge. Sobald das Rezept mit derselben ID in
   der Sammlung steht, verschwindet der Entwurf auf dem Gerät von selbst. Die ID
   kommt aus `slugify()` – die Kopien in `app.js` und in der Funktion müssen zu
   `build.py` passen. Wird der Titel bei der Überarbeitung geändert, bleibt der
   Entwurf stehen, bis man ihn entfernt.

`entwuerfe/` liest `build.py` nicht. Ein versehentlich unbearbeitet
gemergter Entwurf taucht also nicht in der Sammlung auf.

**Einrichtung (einmalig, nur im Netlify-Dashboard):**
- `GITHUB_TOKEN`: Fine-grained Token, nur Repository `rezepteheft`,
  Berechtigungen *Contents* und *Pull requests* jeweils Read and write.
- `REZEPT_CODE`: Zugangscode für Einreichende.
- Optional `GITHUB_REPO` (Standard `mabro257/rezepteheft`).
Fehlt eine Variable, antwortet die Funktion mit 503, und die App speichert das
Rezept als „Nicht gesendet“.

**Bildprompt-Vorlage** (Stil der vorhandenen Bilder, Beispiel Gözleme):

```
Strictly black-and-white pen-and-ink engraving illustration, monochrome black
ink on white paper only, vintage cookbook etching style with fine
cross-hatching and stippling. A single round ceramic plate seen from a slight
three-quarter angle, holding <Gericht mit sichtbaren Zutaten>. <Details:
Anschnitt, Garnitur>. Three thin curling wisps of steam rising above. Pure
white background, no shadow on the background, no table, no text, isolated
centered composition, square format 1:1. Absolutely no color anywhere: no
colored food, no sepia, no beige or cream paper tone, no tinted highlights, no
gray watercolor washes - only black ink lines, hatching and dots on pure white.
```

Der Schluss gegen Farbe ist auf Marcels Wunsch bewusst so ausführlich: Die
Bilder sollen ausschließlich schwarz-weiß sein. Ein Farbton oder cremefarbenes
Papier würde außerdem von `mix-blend-mode: multiply` nicht ausgeblendet und
passte nicht zu den übrigen Bildern.

Die Funktion ruft nur öffentliche Adressen ab (keine lokalen oder internen
Hosts) und das nur mit gültigem Code, damit sie kein offener Abrufdienst wird.

**Teilen an die App (nur Android, App muss installiert sein):** `share_target`
im Manifest öffnet die App mit `?title=&text=&url=`. `takeShared()` sucht den
Link (viele Apps schreiben ihn in `text`), räumt die Adresse auf und springt in
„Aus dem Netz übernehmen“; mit gemerktem Code wird das Rezept sofort geholt.
Längerer Begleittext landet im Textfeld, falls die Seite nichts hergibt
(Instagram). Eine schon installierte App übernimmt das neue Manifest erst nach
einiger Zeit; neu installieren beschleunigt es. iPhones können das nicht.

### 6.3 Änderungsvorschläge

„Änderung vorschlagen“ am Ende jedes Rezepts schickt Art, Text und optional
den Namen an `/api/rezept-einreichen` mit `action: "feedback"`. Die Funktion
legt je Vorschlag eine Datei `vorschlaege/<Zeitstempel>_<rezept-id>.md` im
Branch `vorschlaege` an (beim ersten Mal von `main` abgezweigt). **Nicht auf
`main`**, damit nicht jeder Vorschlag einen Deploy auslöst.

Wunsch von Marcel: Die Vorschläge werden **im Chat gemeinsam durchgegangen**.
Ablauf: `git fetch origin vorschlaege`, Dateien lesen, Änderung am Rezept auf
`main` umsetzen (Freigabe wie immer), danach im Branch `vorschlaege` den
Status auf `erledigt` setzen oder die Datei löschen.

Braucht den Zugangscode wie das Einreichen (gemerkt im Gerät, sonst Feld im
Formular). Bis Oktober 2026 lief das über Netlify Forms; das versteckte
Formular in `index.html` ist entfernt.

### Entfernt (nicht versehentlich, sondern auf Wunsch)

Einkaufsliste, Favoriten/Merken, „Überrasch mich", Aufwand/Schwierigkeitsgrad,
Statistikzeile auf der Startseite, Dateiname unter dem Rezept, Entwicklerhinweis
in der Seitenleiste. Nicht wieder einbauen ohne Rückfrage.

### Robustheit beim Start

`resetFilters()` läuft vor dem ersten Render und setzt alle Eingaben auf
Standard — Chrome stellt beim Wiederherstellen eines Tabs alte Feldwerte
zurück, ohne ein Event auszulösen, wodurch Anzeige und Zustand auseinanderliefen.
Der Zugriff auf einzelne Bedienelemente läuft über einen `set()`-Helfer, damit
ein fehlendes Element nie die ganze Liste verschwinden lässt.

### Design

**Neugestaltung Januar 2027** nach sechs Regeln, die für jede Änderung gelten:
1. **Rangfolge:** je Ansicht eine Überschrift und ein Hauptknopf (`.cta`).
   Zweitrangiges klappt auf (`disc`) oder steht hinter den drei Punkten.
2. **Symbole statt Emojis:** eine Familie (`ICONS`, `ic()` in app.js), Raster
   24 px, Strich 1,5 px, runde Enden, Textfarbe. Tippflächen mindestens 44 px.
3. **Farbe:** nur Variablen (`--surface`, `--raised`, `--text`, `--text-2`,
   `--border`, `--accent`). Ein Akzent, das Logo-Grün `#1F6B45`, für
   Hauptknopf, aktive Zustände und wichtige Zahlen. Keine Verläufe.
4. **Abstände** 8, 16, 24, 32, 48 px, Seitenrand 16 px (Computer 24 px).
5. **Schrift:** Bricolage Grotesque in 400 und 600, vier Stufen: `.title` 32/40,
   `.head` 20/24, `.body` 16/24, `.cap` 13/16. Keine Serife, keine Mono.
6. **Glas** (`.glass`) nur für Schwebendes: Leiste, Suche, runde Knöpfe,
   Auswahl von unten, Timer. Kein Schatten, Hauptknopf deckend, Kontrast
   mindestens 4,5:1. Die Lichtbrechung am Rand (`refract`) zeigen nur
   Chromium-Browser, andere die Unschärfe allein.

Rezeptbilder sind schwarz-weiße Gravuren (Prompt-Vorlage in 6.2).
Die Liste zeigt Bild, Titel, Zeit und Kalorien. **Ohne Kategorie, Tags,
Portionen und Zutatenzahl** (auf Wunsch entfernt). Angemeldet kommen die
Bewertung und ein Symbol mit zwei Pfeilen dazu, wenn das Gericht vorgeschlagen
werden darf. Kein Kopfkasten über der Liste (auf Wunsch entfernt).

**Logo (Dezember 2026):** Monogramm-„R“ mit Löffel als Schaft und
Safranblatt, porzellanfarben auf Tinte `#141A15`. Liegt in `public/icons/`
als Favicon (16/32 px), Apple-Icon (180 px) und Manifest-Icons (192/512 px,
dazu eine „maskable“-Fassung mit Rand für Android). `manifest.webmanifest`
macht die Seite auf dem Startbildschirm zur App (`display: standalone`, ohne
Browserleiste). Erzeugt aus dem Gemini-Entwurf: dunkles Feld ausgeschnitten,
Ecken und Hintergrund auf exakt `#141A15` gesetzt – die Rundung macht das
Handy selbst.

## 7. Bring!-Import

Bring! importiert **Rezepte**, keine Listen, und holt sie serverseitig von einer
öffentlichen URL. Deshalb erzeugt `build.py` zu jedem Rezept eine Seite unter
`public/rezept/<id>.html` mit schema.org-Auszeichnung. Der Button ruft
`api.getbring.com/rest/bringrecipes/deeplink` mit `url`, `source=web`,
`baseQuantity` und `requestedQuantity` auf — Bring rechnet die Mengen anhand der
eingestellten Portionszahl selbst um.

**Absolute URLs sind Pflicht.** Nachdem die Rezeptbilder dazukamen, stand im
JSON-LD zuerst ein relativer Pfad (`../bilder/<id>.jpg`); Bring! meldete
daraufhin „falsches Format". Der Parser läuft auf Bring-Servern und kann einen
relativen Pfad nicht auflösen. `build.py` setzt `image` und `canonical` deshalb
über die Konstante `SITE_URL` zusammen (liest Netlifys `URL` bzw.
`DEPLOY_PRIME_URL`, sonst `https://rezepteheft.netlify.app`). Beim Umzug auf
eine andere Domain nichts ändern müssen — Netlify liefert die Variable selbst.

Funktioniert nur auf der öffentlichen Adresse, nicht lokal.

**Ganzer Plan auf einmal:** Weil Bring! nur einzelne Rezeptseiten einliest, gibt
die Funktion `einkauf.mjs` mehrere Rezepte als eine Seite aus:
`/einkauf/<id>_<portionen>~<id>_<portionen>`. Aufzählungen ohne Menge („Salz,
Pfeffer, Chili“) zerlegt build.py in einzelne Zutaten (`parts_of`, Feld `parts`),
damit jede ankommt und einzeln als vorhanden gelten kann. Sie liest `data/recipes.json`,
rechnet auf die Portionen um, zählt gleiche Zutaten zusammen (TL/EL ineinander,
sonst nur bei gleicher Einheit), lässt Wasser weg und nimmt bei Bereichen den
größeren Wert. Gespeichert wird nichts. Die Rundung muss zu `roundHalf()` in
`app.js` passen.

## 8. Deployment

Git-Repo mit Netlify verbinden. Drag & Drop funktioniert **nicht**, weil Netlify
dabei keinen Build ausführt und die Daten damit nicht erzeugt werden.

```toml
publish = "public"
command = "python3 build.py"
```

  case-insensitiv gelesen). Datenbank-ID steckt als Standardwert im Skript.
- Assets ein Jahr cachen (Hash-URLs), HTML nie.
- Änderungsvorschläge liegen im Branch `vorschlaege` (siehe 6.3), nicht mehr
  in Netlify Forms. Ältere Einsendungen stehen noch im Netlify-Dashboard.

## 9. Offene Punkte


- **Lebensmittelmarken** stehen noch in drei Rezepten („Uncle Bens Reis
  Mexican", „LikeHack", „Vegeta"). Gerätemarken sind entfernt, Lebensmittel
  bewusst nicht.
- **Nährwerte** sind mit üblichen Durchschnittswerten berechnet (5.7).

## 10. Arbeitsanweisungen für Folgechats

1. **Neues Rezept?** Skill `rezept-erstellen` verwenden. Er enthält Format,
   Vorlage, Beispiel und Checkliste. Eingereichte Rezepte aus der App nach 6.2
   bearbeiten – immer mit neuem Gemini-Bildprompt, Merge erst nach Marcels
   Freigabe.
2. **Nach jeder Änderung an Rezepten oder Regeln `python3 build.py` laufen
   lassen** und die Hinweise abarbeiten.
3. **Nach Regeländerungen an Tags die `Tags:`-Zeilen neu erzeugen.** Sonst
   wirkt die Änderung nicht.
4. **Fließtext gegenlesen.** Nach jedem Eingriff in `annotate_steps` stichprobenartig
   prüfen, ob Mengen an sinnvollen Stellen stehen — die Fehler sind still.
5. **Textersetzungen per Skript kontrollieren.** In diesem Projekt sind mehrfach
   `str.replace`-Aufrufe ins Leere gelaufen, weil sich der Zielstring vorher
   geändert hatte. Immer danach prüfen, ob die Ersetzung tatsächlich griff.
6. **Keine Entwicklerhinweise im Interface.** Kein Dateiname, kein Format, kein
   Build-Befehl.
7. **Vor dem Deploy prüfen:** Rezeptzahl, keine Parser-Hinweise, keine
   Gerätemarken, Asset-Hashes in `index.html` aktualisiert.
8. **Bei Problemen auf echten Geräten zuerst das Deployment abrufen**, statt zu
   raten — der Pixel-Fall war nur so zu klären.

## 11. Zahlen zum Stand

- 94 Rezepte: 59 Hauptspeise, 8 Backen, 8 Vorspeise, 8 Zutat, 6 Snack, 3 Beilage, 2 Dessert
- 14 Tags, häufigste: Pfannengericht 45, Schnell 41, Ofengericht 37, Meal Prep 32, Vegan 30
- 1000 Mengen im Fließtext verknüpft (alle Zubereitungsvarianten mitgezählt)
- 13 Rezepte mit zwei Zubereitungen („Am selben Tag“ / „Am Vortag vorbereiten“),
  4 Menüs, Verknüpfungen über „Passt dazu“ bei rund 45 Rezepten

28 Rezepte stammen aus dem Pinterest-Abschnitt „Ausprobiert und Lecker :)“
(lorenabrockmann/essen). Die Pins liefert Pinterests öffentliche Resource-API
(`BoardSectionResource` für die ID, dann `BoardSectionPinsResource`, page_size
höchstens 50); die Rezepte kamen aus schema.org-Daten bzw. dem Seitentext.
Fleisch wurde vegetarisch ersetzt (Speck → Räuchertofu, Hähnchen → Tofu bzw.
vegane Hähnchenstücke, Hühnerbrühe → Gemüsebrühe). Nicht übertragbar, weil die
Seite weg ist, hinter einem Login liegt oder das Archiv blockte:
Limette-Basilikum-Risotto mit Burrata, Kartoffel-Halloumi-Auflauf,
Kichererbsen-Masala, Blumenkohl-Wings mit Honig-Senf-Dip, Ofengemüse mit
Ziegenkäse, Kürbissuppe mit Kokosmilch, Afrikanischer Erdnusseintopf,
Kartoffel-Brokkoli-Pfanne mit Feta, Kichererbsen-Pfanne mit Feta,
Kürbisgemüse mit karamellisiertem Ziegenkäse, Auberginen-Reispfanne mit Feta,
Flammkuchen mit Pesto.
- Alle Rezepte mit Nährwerten
- Code: ~900 Zeilen `build.py`, ~600 `app.js`, ~700 CSS
