# Free Quiz

Lernkarten-App für die Schule. Läuft direkt im Browser, ohne Installation und ohne Konto.

## Starten

`index.html` doppelklicken. Fertig.

Die Sets werden im Browser gespeichert (localStorage), also nur auf diesem Gerät und in diesem Browser.
Über **Sicherung herunterladen** auf der Startseite bekommst du eine Datei, mit der du alles
wiederherstellen oder auf ein anderes Gerät übertragen kannst.

## Funktionen

- **Lernsets** anlegen, bearbeiten, löschen (Papierkorb auf der Kachel oder „Löschen“ in der Set-Übersicht, mit Bestätigung)
- **Fächer**: auf der Startseite mit „+ Neues Fach“ anlegen und Sets zuordnen, umbenennen oder löschen (Sets bleiben); Knöpfe filtern danach.
  Gespeichert in `settings.subjects` (auch leere Fächer) und `set.subject`.
  Jedes Fach hat eine von 10 Farben (`SUBJECT_COLORS` in `js/logic.js`), neue Fächer eine zufällige; gespeichert als Nummer in `settings.subjectColors`. Beim Teilen wird es nicht mitgeschickt
- **Vokabeln einfügen** (Ctrl+V, z. B. nach PowerToys Text Extractor mit Win+Shift+T)
  - erkennt „eine Karte pro Zeile“ (`boss - Chef`, Tabulator, `;`) und „erst alle Begriffe, dann alle Definitionen“
  - Vorschau vor dem Übernehmen: Zeilen verbinden, löschen, einfügen, Begriff/Definition tauschen,
    Grenze zwischen den Blöcken verschieben, Tippfehler direkt korrigieren
  - warnt, wenn die Anzahl Begriffe und Definitionen nicht passt, und markiert vermutliche Fortsetzungszeilen
  - Modus „Zwei Spalten getrennt“: Begriffe und Definitionen in zwei Feldern einfügen
  - Modus „PDF“: PDF mit einer Vokabelliste auswählen oder hineinziehen
    - Text wird mit [PDF.js](https://github.com/mozilla/pdf.js) im Browser ausgelesen, nichts wird hochgeladen
    - linke und rechte Spalte werden über die Position erkannt und als Paare zugeordnet
    - Quizlet-Listen (Drucken → Layout „groß“): Kopfzeile und Seitenzahl fallen weg, der Name wird als Titel übernommen
    - Anleitung mit Bildern für Nutzer: `#/anleitung` (Bilder in `img/anleitung`, persönliche Dateien darauf sind unkenntlich)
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
  - **per Link** (`#/s/<Link>`): Teilen und Öffnen nur mit Konto; der Link zeigt eine Kopie, die man aktualisieren oder beenden kann
  - **als Datei**, auch ohne Konto:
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
| `_headers` | Sicherheits-Header und erlaubte Adressen, für Cloudflare und die Vorschau |
| `netlify.toml` | Altes Hosting: Weiterleitung der Netlify-Adresse |
| `wrangler.jsonc`, `.assetsignore` | Hosting bei Cloudflare: Einstellungen und Dateien, die nicht hochgeladen werden |
| `js/logic.js` | Lernlogik ohne Oberfläche: Antworten prüfen, Wiederholung, Import |
| `js/storage.js` | Speichern im Browser |
| `js/app.js` | Oberfläche und Seiten |
| `emails/` | Texte der E-Mails (werden nicht auf die Website geladen) |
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
- E-Mails (Bestätigung, neues Passwort) verschickt Resend über SMTP, Absender `noreply@nostec.site`.
  Die Texte liegen in `emails/` und sind von Hand in Supabase eingetragen (Authentication → Emails): bei Änderungen beides anpassen.
  Limits: 60 pro Stunde (Supabase), 100 pro Tag und 3000 pro Monat (Resend, gratis). Der Schlüssel steht nur in Supabase, nie im Code.
- Der Passwort-Link führt auf `#/passwort/<Schlüssel>` und wird erst beim Speichern eingelöst (`verifyOtp`).
  So geht er in jedem Browser und lässt sich mehrmals öffnen.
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

Teilen per Link:

- Kopien liegen in `private.shared_sets` (höchstens 100 pro Konto, 2000 Karten und 500 KB pro Set), gelöscht mit dem Konto
- Funktionen `share_set`, `my_share`, `stop_share`, `open_share`, alle nur für angemeldete Konten
- Einen gemeldeten Link sperren: `delete from private.shared_sets where id = '...';`

Eigene Statistik:

- `track_view(...)` zählt Seitenaufrufe in `private.stats_daily` (nur Tagessummen, keine IP-Adressen).
  Für angemeldete Konten zusätzlich Tag und Anzahl Aufrufe in `private.stats_accounts` (nicht welche Seiten; pg_cron löscht nach 90 Tagen).
  Gezählt wird nur mit Zustimmung im Banner und nur auf nostec.site
- `track_session(event)` hält für angemeldete Konten in `private.stats_sessions` fest, von wann bis wann sie da waren
  (`login`/`open` = Beginn, `ping` jede Minute bei Aktivität, `logout` = abgemeldet; nach 30 Minuten Pause neuer Eintrag; pg_cron löscht nach 30 Tagen)
- Gäste: nicht angemeldete Browser mit Zustimmung. Der Browser erzeugt beim ersten Öffnen eines Sets eine Zufallsnummer (`free-quiz:guest`), `track_guest(guest, event, device, region)`
  macht daraus „Gast 17“ (`private.stats_guests`, `stats_guest_days`, `stats_guest_sessions`; keine IP, keine Verknüpfung mit Konten, pg_cron
  `purge-stats-guests` löscht nach 30 Tagen, höchstens 2000 neue pro Tag). Statistik abgewählt: `forget_guest(guest)` löscht alles sofort.
  Profil `#/statistik/gast-<Nummer>`: `get_guest_stats(guest)`
- Seite `#/statistik` (Menüpunkt im Kontomenü) nur für Konten in `private.stats_admins`; `get_stats(days)` prüft das in der Datenbank
- Profil `#/statistik/<Konto-ID>` (Klick auf einen Namen): `get_account_stats(account)` liefert nur, was mit Zustimmung erfasst wurde
- Konto sperren und löschen (Knöpfe im Profil, nur für Konten in `private.stats_admins`; Betreiber-Konten sind geschützt):
  `admin_block_account(account, reason, block_ip)`, `admin_unblock_account`, `admin_delete_account(account, email)`, `admin_find_account(email)`.
  Sperren stehen in `private.account_blocks`. `not_blocked()` verweigert Gesperrten in der Datenbank das Laden, Speichern und Teilen;
  ihre geteilten Links gehen solange nicht. Anmelden geht noch, damit die App den Grund zeigen kann (`my_block()`).
  Gesperrte bleiben angemeldet, sehen aber nur die Sperrseite, ihre Mitteilungen und den Datenschutz
- IP-Sperre (Häkchen beim Sperren): `private.ip_blocks`, 30 Tage (pg_cron `purge-ip-blocks`), verhindert nur neue Konten.
  Die IP kommt aus der letzten Anmeldung in `auth.sessions`; bei IPv6 gilt das /64-Netz. Geprüft wird in `hook_before_user_created`.
  Der Hook muss in Supabase eingeschaltet sein: Authentication → Auth Hooks → Before User Created → Postgres, Schema `public`.
  Liste und Aufheben: `admin_ip_blocks()`, `admin_lift_ip_block(block)`
- Mitteilungen und Tickets (`#/mitteilungen`, Glocke im Kontomenü): Tabellen `private.tickets` und `private.ticket_messages`,
  Funktionen `ticket_new`, `ticket_list`, `ticket_read`, `ticket_reply`, `ticket_close`, `admin_send_message(account, topic, message)`.
  „Set melden“ auf der Seite eines geteilten Links: `report_share(link, message)` legt ein Ticket mit `share_id` und `share_owner` an
  (nur für den Betreiber sichtbar; höchstens 5 offene Meldungen pro Konto, zählen nicht zu den Tickets).
  `my_inbox()` liefert jede Minute die Zahl der ungelesenen Tickets und eine eigene Sperre. Höchstens 3 offene Tickets und 20 Nachrichten
  pro Stunde und Konto; pg_cron (`purge-tickets`) löscht Erledigtes nach 90 Tagen, Offenes nach einem Jahr ohne neue Nachricht
- Konto freischalten: `insert into private.stats_admins select id from auth.users where email = '...';`
- Ändert sich, wofür die Zustimmung gilt, `CONSENT_VERSION` in `js/logic.js` erhöhen: dann fragt der Banner alle nochmal

Hosting bei Cloudflare (seit 23. Dezember 2026, vorher Netlify):

- Worker `free-quiz`, verbunden mit diesem GitHub-Repository. Jeder Push auf `main` wird veröffentlicht (`npx wrangler deploy`)
- Domain bei INWX, DNS bei Cloudflare. Route `nostec.site/*` zeigt auf den Worker. Die DNS-Einträge müssen auf „Proxied“ stehen;
  ihre Ziele (Netlify) werden nicht mehr benutzt
- `www` leitet per Redirect Rule auf `nostec.site` um, „Always Use HTTPS“ ist eingeschaltet
- `netlify.toml` wird nur noch gebraucht, solange das Netlify-Projekt besteht
