# Free Quiz

Lernkarten-App für die Schule. Läuft direkt im Browser, ohne Installation und ohne Konto.

## Starten

`index.html` doppelklicken. Fertig.

Die Sets werden im Browser gespeichert (localStorage), also nur auf diesem Gerät und in diesem Browser.
Über **Sicherung herunterladen** auf der Startseite bekommst du eine Datei, mit der du alles
wiederherstellen oder auf ein anderes Gerät übertragen kannst.

## Funktionen

- **Lernsets** anlegen, bearbeiten, löschen (Papierkorb auf der Kachel oder „Löschen“ in der Set-Übersicht, mit Bestätigung)
- **Vokabeln einfügen** (Ctrl+V, z. B. nach PowerToys Text Extractor mit Win+Shift+T)
  - erkennt „eine Karte pro Zeile“ (`boss - Chef`, Tabulator, `;`) und „erst alle Begriffe, dann alle Definitionen“
  - Vorschau vor dem Übernehmen: Zeilen verbinden, löschen, einfügen, Begriff/Definition tauschen,
    Grenze zwischen den Blöcken verschieben, Tippfehler direkt korrigieren
  - warnt, wenn die Anzahl Begriffe und Definitionen nicht passt, und markiert vermutliche Fortsetzungszeilen
  - Modus „Zwei Spalten getrennt“: Begriffe und Definitionen in zwei Feldern einfügen
  - Modus „PDF“: PDF mit einer Vokabelliste auswählen oder hineinziehen
    - Text wird mit [PDF.js](https://github.com/mozilla/pdf.js) im Browser ausgelesen, nichts wird hochgeladen
    - linke und rechte Spalte werden über die Position erkannt und als Paare zugeordnet
    - nur PDFs mit echtem Text, keine eingescannten Bilder
- **Karteikarten**: umdrehen (Antippen/Leertaste), dann einordnen
  - nach rechts wischen (oder →): **Kann ich**, nach links (oder ←): **Noch lernen**
  - „Kann ich“ zählt als **gekonnt**, „Noch lernen“ als **am Lernen**
  - nach jeder Runde kommen nur die „Noch lernen“-Karten nochmal, bis alle sitzen
  - Rückgängig (↶ oder Rücktaste), mischen, Seiten tauschen
- **Lernen**: Antwort wird eingetippt
  - beim Start wie bei den Karteikarten: Stapel „Noch lernen“ / „Kann ich“, dann **alle** oder nur die **noch zu lernenden** Karten üben; 10, 20 oder alle pro Runde
  - beim ersten Versuch richtig = **gekonnt**, kommt nicht mehr dran (praktisch bei vielen Vokabeln)
  - falsche Karten kommen in derselben Runde nochmal und in der nächsten Runde zuerst
  - erkennt kleine Tippfehler („Fast!“) und erlaubt „Ich hatte recht“
  - mehrere richtige Antworten mit `/` trennen: `fast / quick`
  - wenn alles gekonnt ist: „Alle Karten“ fragt nochmal alles ab, z. B. vor dem Test
- **Multiple Choice**: eigener Modus, richtige Antwort aus 4 Möglichkeiten wählen (Tasten 1–4)
  - falsche Antworten kommen aus demselben Set
  - gleiche Startauswahl wie beim Lernen: alle oder nur noch zu lernende, 10, 20 oder alle Fragen; am Ende „Falsche nochmal“
  - richtig = gekonnt, falsch = am Lernen
- **Ein gemeinsamer Fortschritt** für Karteikarten, Lernen und Multiple Choice: jede Karte ist
  **Neu**, **Am Lernen** oder **Gekonnt**, egal in welchem Modus man übt; die Set-Übersicht zeigt die Karten danach gruppiert
- **Set teilen**: Knopf „Teilen“ auf der Set-Seite, verschickt nur Begriffe und Definitionen, ohne Fortschritt
  - am Handy über das Teilen-Menü (WhatsApp, Mail, …), am PC als Datei
  - die andere Person lädt die Datei auf der Startseite mit „Datei laden“
- **Beispiel-Set** mit 30 Englisch-Vokabeln zum Ausprobieren

- **Altersabfrage, Cookie-Banner, Datenschutz**
  - beim ersten Besuch: „Bist du 18 Jahre oder älter?“; bei „Nein“ wird der Zugang gesperrt (nicht gespeichert: nach dem Neuladen kommt die Frage wieder; „Ja“ wird gespeichert)
  - danach Cookie-Banner mit „Notwendig“ (immer aktiv) und „Statistik“ (vorausgewählt nur mit Schweizer Zeitzone, sonst aus),
    Knöpfe „Alle akzeptieren“ (farbig) / „Auswahl speichern“ / „Alle ablehnen“
  - im Footer: „Datenschutz“ (Seite `#/datenschutz`) und „Cookie-Einstellungen“ zum Ändern der Auswahl
  - Angaben für die Datenschutzerklärung (verantwortliche Person, E-Mail, Hoster)
    stehen oben im Abschnitt `SITE` in `js/app.js`

- **Animationen**: Seiten und Kacheln gleiten rein, Buttons reagieren auf Maus und Klick, Karten ploppen rein,
  falsche Antworten wackeln, Konfetti wenn alles sitzt (aus, wenn im System „Bewegung reduzieren“ eingestellt ist)

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Grundgerüst der Seite |
| `css/style.css` | Gestaltung (mit Dark Mode) |
| `fonts/` | Schriftart Outfit (freie Lizenz, `OFL.txt`) |
| `js/theme.js` | setzt Hell/Dunkel vor dem Zeichnen der Seite |
| `_headers` | Sicherheits-Header und erlaubte Adressen, für Netlify und Cloudflare |
| `netlify.toml` | Hosting bei Netlify: Weiterleitung der alten Adresse |
| `wrangler.jsonc`, `.assetsignore` | Hosting bei Cloudflare: Einstellungen und Dateien, die nicht hochgeladen werden |
| `js/logic.js` | Lernlogik ohne Oberfläche: Antworten prüfen, Wiederholung, Import |
| `js/storage.js` | Speichern im Browser |
| `js/app.js` | Oberfläche und Seiten |
| `tests/logic.test.js` | Tests für die Lernlogik |

## Tests

```
npm test
```

Braucht nur Node.js, keine weiteren Pakete.

## Konto (Supabase)

Anmeldung und Speichern im Konto laufen über **Supabase** (Projekt `free-quiz`, Region Zürich `eu-central-2`).
Verbindungsdaten stehen oben im Abschnitt `BACKEND` in `js/app.js` (der *publishable key* darf öffentlich sein).
Die Bibliothek `@supabase/supabase-js` wird beim Start von jsDelivr geladen.

- Registrieren mit E-Mail-Bestätigung, Anmelden, „Passwort vergessen“, Abmelden, Konto löschen
- Sets, Fortschritt und Einstellungen werden nach jeder Änderung automatisch ins Konto gespeichert;
  beim Anmelden werden die Sets vom Gerät mit denen im Konto zusammengeführt (neuere Fassung gewinnt)
- Konflikte zwischen zwei Geräten werden zusammengeführt; ohne Verbindung wird später nachgeholt

Datenbank (Tabelle `public.user_data`, eine Zeile pro Konto):

- Row Level Security: lesen nur die eigene Zeile, direktes Schreiben ist verboten
- `save_user_data(base_rev, new_sets, new_settings)` speichert nur, wenn die Version passt (sonst `conflict`), max. 5 MB
- `delete_my_account()` löscht das eigene Konto samt Daten

Einstellungen im Supabase-Dashboard (Authentication → URL Configuration):
*Site URL* = Adresse der App, *Redirect URLs* = alle Adressen, unter denen die App läuft (auch `http://localhost:5173/**` zum Testen).

Sicherheit:

- Login-Protokolle stehen in `auth.audit_log_entries`; ein täglicher `pg_cron`-Job (`purge-auth-audit-log`) löscht Einträge nach 30 Tagen
- Bot-Schutz mit Cloudflare Turnstile (Widget «Free Quiz», erlaubt für nostec.site und localhost); aus, wenn `captchaKey` in `BACKEND` leer ist.
  Einschalten: Site Key in `js/app.js` eintragen und veröffentlichen, **danach** im Supabase-Dashboard unter
  Authentication → Attack Protection den Secret Key eintragen. Der Secret Key gehört nie in dieses Projekt.
- Neue externe Dienste müssen in `_headers` in der Content-Security-Policy erlaubt werden

Eigene Statistik:

- `track_view(...)` zählt Seitenaufrufe in `private.stats_daily` (nur Tagessummen, keine IP-Adressen).
  Für angemeldete Konten zusätzlich Tag und Anzahl Aufrufe in `private.stats_accounts` (nicht welche Seiten; pg_cron löscht nach 90 Tagen).
  Gezählt wird nur mit Zustimmung im Banner und nur auf nostec.site
- Seite `#/statistik` (Menüpunkt im Kontomenü) nur für Konten in `private.stats_admins`; `get_stats(days)` prüft das in der Datenbank
- Konto freischalten: `insert into private.stats_admins select id from auth.users where email = '...';`
- Ändert sich, wofür die Zustimmung gilt, `CONSENT_VERSION` in `js/logic.js` erhöhen: dann fragt der Banner alle nochmal

Umzug zu Cloudflare (vorbereitet, noch nicht umgestellt):

1. Diese Dateien nach GitHub pushen
2. Cloudflare: Workers & Pages, Projekt aus dem GitHub-Repository `free-quiz` erstellen. Name `free-quiz`, Branch `main`,
   Build-Befehl leer, Deploy-Befehl `npx wrangler deploy`
3. Auf der Testadresse (`….workers.dev`) prüfen. Für den Login dort die Adresse in Cloudflare Turnstile erlauben
4. Domain `nostec.site` in Cloudflare hinzufügen. Heutige DNS-Einträge: `A nostec.site 75.2.60.5` und
   `CNAME www free-quiz-j3xi.netlify.app`, keine E-Mail-Einträge, kein DNSSEC
5. Bei INWX die Nameserver von Cloudflare eintragen und warten, bis die Domain aktiv ist (Netlify läuft weiter)
6. `nostec.site` dem Projekt als eigene Domain zuweisen, `www` auf `nostec.site` umleiten
7. Hoster in `js/app.js` (`SITE.host`) ändern, `workers.dev`-Adresse abschalten, zuletzt die automatischen Netlify-Deploys stoppen
