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
- **Karteikarten**: umdrehen (Antippen/Leertaste), dann einordnen
  - nach rechts wischen (oder →): **Kann ich**, nach links (oder ←): **Noch lernen**
  - beide Stapel werden gespeichert und in der Set-Übersicht getrennt angezeigt
  - nach jeder Runde kommen nur die „Noch lernen“-Karten nochmal, bis alle sitzen
  - Rückgängig (↶ oder Rücktaste), mischen, Seiten tauschen
- **Lernen**: Runden mit bis zu 10 Karten, Antwort wird eingetippt
  - beim ersten Versuch richtig = **gekonnt**, kommt nicht mehr dran (praktisch bei vielen Vokabeln)
  - falsche Karten kommen in derselben Runde nochmal und in der nächsten Runde zuerst
  - erkennt kleine Tippfehler („Fast!“) und erlaubt „Ich hatte recht“
  - mehrere richtige Antworten mit `/` trennen: `fast / quick`
  - wenn alles gekonnt ist: „Alles nochmal abfragen“, z. B. vor dem Test
- **Beispiel-Set** mit 30 Englisch-Vokabeln zum Ausprobieren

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
