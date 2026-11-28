# Free Quiz

Lernkarten-App für die Schule. Läuft direkt im Browser, ohne Installation und ohne Konto.

## Starten

`index.html` doppelklicken. Fertig.

Die Sets werden im Browser gespeichert (localStorage), also nur auf diesem Gerät und in diesem Browser.
Über **Sicherung herunterladen** auf der Startseite bekommst du eine Datei, mit der du alles
wiederherstellen oder auf ein anderes Gerät übertragen kannst.

## Funktionen

- **Lernsets** anlegen, bearbeiten, löschen
- **Ganze Liste einfügen**: eine Karte pro Zeile, getrennt durch Tabulator, `;` oder ` - `
  (zwei Spalten aus Excel/Word direkt hineinkopieren)
- **Karteikarten**: umdrehen (Klick/Leertaste), blättern (Pfeiltasten), mischen, Seiten tauschen
- **Lernen**: Runden mit 10 Karten
  - neue Karten als Multiple Choice, sobald sie sitzen selbst eintippen
  - falsche Karten kommen in derselben Runde nochmal
  - erkennt kleine Tippfehler („Fast!“) und erlaubt „Ich hatte recht“
  - mehrere richtige Antworten mit `/` trennen: `fast / quick`
- **Wiederholung nach Leitner-System**: Karten, die sitzen, kommen erst nach 1, 3, 7, 14, 30 Tagen wieder

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Grundgerüst der Seite |
| `css/style.css` | Gestaltung (mit Dark Mode) |
| `js/logic.js` | Lernlogik ohne Oberfläche: Antworten prüfen, Wiederholung, Import |
| `js/storage.js` | Speichern im Browser |
| `js/app.js` | Oberfläche und Seiten |
| `tests/logic.test.js` | Tests für die Lernlogik |

## Tests

```
npm test
```

Braucht nur Node.js, keine weiteren Pakete.
