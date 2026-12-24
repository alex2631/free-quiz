/*
 * Free Quiz – Lernlogik
 * Reine Funktionen ohne Zugriff auf die Seite (DOM). Dadurch laufen sie
 * im Browser und in Node (für die Tests).
 */
(function (root) {
  'use strict';

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Fisher-Yates: gibt eine gemischte Kopie zurück
  function shuffle(arr, rand = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Import aus einer Textliste ----------

  // Reihenfolge = Priorität. Tabulator kommt beim Kopieren aus Excel/Word.
  const SEPARATORS = ['\t', ';', ' – ', ' - ', ' = '];

  function parseImport(text) {
    const cards = [];
    const skipped = [];
    String(text).split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const sep = SEPARATORS.find((s) => line.includes(s));
      if (!sep) {
        skipped.push(i + 1);
        return;
      }
      const idx = line.indexOf(sep);
      const term = line.slice(0, idx).trim();
      const definition = line.slice(idx + sep.length).trim();
      if (!term || !definition) {
        skipped.push(i + 1);
        return;
      }
      cards.push({ term, definition });
    });
    return { cards, skipped };
  }

  // ---------- Import aus zwei Spalten ----------
  // Texterkennung (z. B. PowerToys Text Extractor, Win+Shift+T) liest eine
  // Tabelle Spalte für Spalte: erst alle Begriffe, dann alle Definitionen.

  function cleanLines(text) {
    return String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }

  // Kein Trennzeichen in den meisten Zeilen -> wahrscheinlich zwei Blöcke
  function looksLikeBlocks(text) {
    const lines = cleanLines(text);
    if (lines.length < 2) return false;
    const withSep = lines.filter((l) => SEPARATORS.some((s) => l.includes(s))).length;
    return withSep < lines.length / 2;
  }

  // Erste Hälfte = Begriffe, zweite Hälfte = Definitionen.
  // Die Grenze kann man in der Vorschau verschieben.
  function splitBlocks(text) {
    const lines = cleanLines(text);
    const mid = Math.ceil(lines.length / 2);
    return { terms: lines.slice(0, mid), defs: lines.slice(mid) };
  }

  // Endet eine Zeile so, ist die nächste vermutlich ihre Fortsetzung
  const CONTINUES = /[;,:/(–-]$/;

  function columnPairs(terms, defs) {
    const rows = [];
    const n = Math.max(terms.length, defs.length);
    const cont = (col, i) => i > 0 && !!(col[i] || '').trim() && CONTINUES.test((col[i - 1] || '').trim());
    for (let i = 0; i < n; i++) {
      rows.push({
        term: (terms[i] || '').trim(),
        def: (defs[i] || '').trim(),
        termCont: cont(terms, i),
        defCont: cont(defs, i),
      });
    }
    return rows;
  }

  // Zeile i mit der Zeile darüber verbinden
  function mergeLine(col, i) {
    const out = col.slice();
    if (i <= 0 || i >= out.length) return out;
    out.splice(i - 1, 2, `${out[i - 1]} ${out[i]}`.trim());
    return out;
  }

  function removeLine(col, i) {
    const out = col.slice();
    out.splice(i, 1);
    return out;
  }

  // Leere Zeile an Stelle i einfügen, der Rest rutscht nach unten
  function insertLine(col, i) {
    const out = col.slice();
    while (out.length < i) out.push('');
    out.splice(i, 0, '');
    return out;
  }

  function swapPair(terms, defs, i) {
    const t = terms.slice();
    const d = defs.slice();
    while (t.length <= i) t.push('');
    while (d.length <= i) d.push('');
    [t[i], d[i]] = [d[i], t[i]];
    return { terms: t, defs: d };
  }

  // dir -1: letzter Begriff wird erste Definition; +1: erste Definition wird letzter Begriff
  function shiftBoundary(terms, defs, dir) {
    const t = terms.slice();
    const d = defs.slice();
    if (dir < 0 && t.length) d.unshift(t.pop());
    if (dir > 0 && d.length) t.push(d.shift());
    return { terms: t, defs: d };
  }

  function pairsToCards(terms, defs) {
    return columnPairs(terms, defs)
      .filter((r) => r.term && r.def)
      .map((r) => ({ term: r.term, definition: r.def }));
  }

  // ---------- Antworten prüfen ----------

  function normalize(s) {
    return String(s ?? '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[.,!?;:"'„“”‚‘’«»()[\]{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function allowedTypos(len) {
    if (len >= 8) return 2;
    if (len >= 4) return 1;
    return 0;
  }

  // "fast / quick" -> ganze Antwort, "fast" und "quick" sind richtig
  function answerVariants(expected) {
    const full = normalize(expected);
    const parts = String(expected).split('/').map(normalize).filter(Boolean);
    return [...new Set([full, ...parts])];
  }

  // Ergebnis: 'correct' | 'almost' (kleiner Tippfehler) | 'wrong'
  function checkAnswer(input, expected) {
    const given = normalize(input);
    if (!given) return 'wrong';
    const variants = answerVariants(expected);
    if (variants.includes(given)) return 'correct';
    const close = variants.some((v) => levenshtein(given, v) <= allowedTypos(v.length));
    return close ? 'almost' : 'wrong';
  }

  // ---------- Lernmodus: gekonnt / noch nicht gekonnt ----------
  // card.progress = { known: true|false, seen: Anzahl Abfragen } oder null (neu).
  // Eine Karte gilt als gekonnt, sobald sie in einer Runde beim ERSTEN Versuch
  // richtig eingetippt wurde. Gekonnte Karten kommen nicht mehr dran.

  function isKnown(card) {
    return !!(card.progress && card.progress.known);
  }

  function applyResult(progress, correct, firstAttempt = true) {
    const p = progress || { known: false, seen: 0 };
    return {
      known: correct ? firstAttempt || p.known : false,
      seen: (p.seen || 0) + 1,
    };
  }

  // Karten für eine Runde: nur noch nicht gekonnte. Zuerst die, die schon
  // mal falsch waren, dann neue.
  // includeKnown: auch gekonnte Karten (wenn man alle nochmal üben will), die kommen zuletzt
  function pickSession(cards, { size = 10, rand = Math.random, includeKnown = false } = {}) {
    const open = cards.filter((c) => !isKnown(c));
    const learning = shuffle(open.filter((c) => c.progress), rand);
    const fresh = shuffle(open.filter((c) => !c.progress), rand);
    const known = includeKnown ? shuffle(cards.filter(isKnown), rand) : [];
    return shuffle(learning.concat(fresh, known).slice(0, size), rand).map((c) => c.id);
  }

  function setStats(cards) {
    const s = { total: cards.length, new: 0, learning: 0, known: 0 };
    for (const c of cards) {
      if (!c.progress) s.new++;
      else if (c.progress.known) s.known++;
      else s.learning++;
    }
    return s;
  }

  // Auch ältere Daten (mit "box" aus der ersten Version) werden übernommen.
  function validProgress(p) {
    if (!p || typeof p !== 'object') return null;
    const known = typeof p.known === 'boolean' ? p.known : Number(p.box) >= 1;
    return { known, seen: Math.max(0, Math.floor(Number(p.seen)) || 0) };
  }

  // Früher hatten die Karteikarten einen eigenen Stapel (card.flash). Jetzt gibt es
  // nur noch einen Fortschritt für alle Modi: gekonnt, wenn eins von beiden es sagt.
  function mergeFlash(progress, flash) {
    const p = validProgress(progress);
    if (flash === 'known') return { known: true, seen: Math.max(1, p ? p.seen : 0) };
    if (flash === 'learning' && !p) return { known: false, seen: 1 };
    return p;
  }

  // Ein Ergebnis aus Karteikarten (Kann ich / Noch lernen) oder Multiple Choice
  function markCard(progress, known) {
    const p = progress || { known: false, seen: 0 };
    return { known: !!known, seen: (p.seen || 0) + 1 };
  }

  // 'new' | 'learning' | 'known' – gleich in allen Modi und in der Übersicht
  function cardState(card) {
    if (!card.progress) return 'new';
    return card.progress.known ? 'known' : 'learning';
  }

  // ---------- Karteikarten: "Kann ich" / "Noch lernen" ----------
  // "Kann ich" = gekonnt, "Noch lernen" = am Lernen (derselbe Fortschritt wie beim Lernen).

  const FLASH_STATES = ['known', 'learning'];

  function flashCounts(cards) {
    const c = { known: 0, learning: 0, unseen: 0 };
    for (const card of cards) {
      const st = cardState(card);
      if (st === 'known') c.known++;
      else if (st === 'learning') c.learning++;
      else c.unseen++;
    }
    return c;
  }

  // Eine Übung besteht aus Runden. Nach jeder Runde kommen nur die Karten
  // nochmal dran, die man noch nicht konnte – so lange, bis man alle kann.
  function flashSession(ids) {
    return { round: 1, queue: ids.slice(), pos: 0, known: [], learning: [], history: [], knownBefore: 0, total: ids.length };
  }

  function flashCurrent(s) {
    return s.pos < s.queue.length ? s.queue[s.pos] : null;
  }

  // prev = vorheriger gespeicherter Zustand der Karte (für Rückgängig)
  function flashMark(s, status, prev = null) {
    const id = flashCurrent(s);
    if (id === null || !FLASH_STATES.includes(status)) return null;
    (status === 'known' ? s.known : s.learning).push(id);
    s.history.push({ id, status, prev });
    s.pos++;
    return id;
  }

  function flashUndo(s) {
    const last = s.history.pop();
    if (!last) return null;
    const list = last.status === 'known' ? s.known : s.learning;
    list.splice(list.lastIndexOf(last.id), 1);
    s.pos--;
    return last;
  }

  function flashRoundDone(s) {
    return s.pos >= s.queue.length;
  }

  function flashAllKnown(s) {
    return flashRoundDone(s) && s.learning.length === 0;
  }

  function flashNextRound(s, rand = Math.random) {
    s.knownBefore += s.known.length;
    s.queue = shuffle(s.learning, rand);
    s.round++;
    s.pos = 0;
    s.known = [];
    s.learning = [];
    s.history = [];
  }

  // ---------- Sicherung laden (Datei kommt von außen -> alles prüfen) ----------

  // ---------- Multiple Choice ----------

  // Antwortmöglichkeiten für eine Karte: die richtige plus falsche aus
  // anderen Karten desselben Sets. Doppelte (gleich geschriebene) fallen weg.
  function mcOptions(cards, card, field, { count = 4, rand = Math.random } = {}) {
    const answer = card[field];
    const seen = new Set([normalize(answer)]);
    const pool = [];
    shuffle(cards.filter((c) => c.id !== card.id), rand).forEach((c) => {
      const key = normalize(c[field]);
      if (key && !seen.has(key)) { seen.add(key); pool.push(c[field]); }
    });
    return shuffle([answer, ...pool.slice(0, count - 1)], rand);
  }

  // Reihenfolge für eine Runde: zufällig, auf `size` Karten begrenzt (0 = alle)
  function mcSession(cards, { size = 0, rand = Math.random } = {}) {
    const ids = shuffle(cards.map((c) => c.id), rand);
    return size > 0 ? ids.slice(0, size) : ids;
  }

  // ---------- PDF: Spalten aus Text-Positionen erkennen ----------

  // words: [{ text, x0, y0, x1, y1 }] einer PDF-Seite (y wächst nach unten).
  // Ergebnis: { columns: true, pairs: [[Begriff, Definition], …] } wenn es eine
  // linke und eine rechte Spalte gibt, sonst { columns: false, lines: [...] }.
  // Bei einer Quizlet-Liste (Drucken → groß) zusätzlich title: Name des Sets.
  function layoutPairs(words) {
    let ws = (words || [])
      .map((w) => ({ ...w, text: String(w.text || '').trim() }))
      .filter((w) => w.text && w.x1 > w.x0 && w.y1 > w.y0);
    if (!ws.length) return { columns: false, lines: [] };

    const { title, rest } = stripPageFrame(ws);
    const quizlet = title !== null;
    const extra = quizlet ? { title } : {};
    ws = rest;
    if (!ws.length) return { columns: false, lines: [], ...extra };

    const heights = ws.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
    const medH = heights[Math.floor(heights.length / 2)];

    // 1. Wörter zu Zeilen zusammenfassen (gleiche Höhe auf der Seite)
    ws.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
    const rows = [];
    for (const w of ws) {
      const yc = (w.y0 + w.y1) / 2;
      const last = rows[rows.length - 1];
      if (last && Math.abs(yc - last.yc) <= medH * 0.55) {
        last.words.push(w);
        last.yc = (last.yc * (last.words.length - 1) + yc) / last.words.length;
      } else {
        rows.push({ yc, words: [w] });
      }
    }
    rows.forEach((r) => r.words.sort((a, b) => a.x0 - b.x0));
    const rowText = (list) => list.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();

    // 2. Senkrechte Lücke zwischen zwei Spalten suchen
    const minX = Math.min(...ws.map((w) => w.x0));
    const maxX = Math.max(...ws.map((w) => w.x1));
    const width = maxX - minX;
    const BINS = 400;
    const binW = width / BINS;
    const cover = new Array(BINS).fill(0);
    for (const w of ws) {
      const a = Math.max(0, Math.floor((w.x0 - minX) / binW));
      const b = Math.min(BINS - 1, Math.floor((w.x1 - minX) / binW));
      for (let i = a; i <= b; i++) cover[i]++;
    }
    const strict = Math.floor(rows.length * 0.05); // ein paar Ausreisser erlaubt
    const wideGap = Math.max(medH * 1.1, width * 0.02);
    const findGap = (allowed, minGap) => {
      let found = null;
      let start = -1;
      for (let i = Math.floor(BINS * 0.1); i <= Math.ceil(BINS * 0.9); i++) {
        const free = i < BINS * 0.9 && cover[i] <= allowed;
        if (free && start < 0) start = i;
        if (!free && start >= 0) {
          const gapW = (i - start) * binW;
          const center = minX + ((start + i) / 2) * binW;
          if (gapW >= minGap && (!found || gapW > found.w)) found = { w: gapW, x: center };
          start = -1;
        }
      }
      return found;
    };
    // Erst streng, dann lockerer: schmale Lücke oder ein Titel quer über beide Spalten
    const best = quizlet ? findGap(strict, medH * 0.25)
      : findGap(strict, wideGap) || findGap(rows.length >= 8 ? Math.max(1, strict) : strict, medH * 0.5);

    if (best) {
      const both = rows.filter((r) => r.words.some((w) => (w.x0 + w.x1) / 2 < best.x)
        && r.words.some((w) => (w.x0 + w.x1) / 2 >= best.x)).length;
      // Schmale Lücke: nur glauben, wenn fast jede Zeile links und rechts etwas hat
      const need = quizlet ? 1 : best.w >= wideGap ? Math.max(2, rows.length * 0.4) : Math.max(5, rows.length * 0.8);
      if (both >= need) {
        const SEP = /^[-–—=:;|]+$/;
        const lines = rows.map((r) => ({
          yc: r.yc,
          left: rowText(r.words.filter((w) => (w.x0 + w.x1) / 2 < best.x && !SEP.test(w.text))),
          right: rowText(r.words.filter((w) => (w.x0 + w.x1) / 2 >= best.x && !SEP.test(w.text))),
        })).filter((l) => l.left || l.right);
        return { columns: true, pairs: joinWrapped(lines, medH * 1.6, quizlet ? medH * 1.5 : 0), ...extra };
      }
    }
    return { columns: false, lines: rows.map((r) => rowText(r.words)).filter(Boolean), ...extra };
  }

  // Kopf einer Quizlet-Liste (Titel und Link) und Seitenzahl „1 / 6“ weglassen.
  // title ist null, wenn es keine Quizlet-Liste ist.
  function stripPageFrame(ws) {
    const bottom = Math.max(...ws.map((w) => w.y1));
    let rest = ws.filter((w) => !(/^\d+\s*\/\s*\d+$/.test(w.text) && w.y1 === bottom));
    const link = rest.find((w) => /quizlet\.com\/_/.test(w.text));
    if (!link) return { title: null, rest };
    const head = rest.filter((w) => w.y1 <= link.y1 + 1);
    const title = head.filter((w) => w.y1 < link.y0 + (link.y1 - link.y0) / 2)
      .sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0).map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
    rest = rest.filter((w) => !head.includes(w));
    return { title, rest };
  }

  // Umgebrochene Zeilen zusammenfügen. Ist nur eine Seite gefüllt, gehört die Zeile zur näheren
  // Nachbarzeile (im Zweifel zur oberen). So klappt es auch, wenn der Begriff in der Mitte neben
  // einer zweizeiligen Definition steht. near: grösster Abstand nach unten, damit ein Titel
  // über der Liste nicht zur ersten Karte kommt. tight: näher als das = sicher dieselbe Karte.
  function joinWrapped(lines, near, tight) {
    const gap = (i) => (i > 0 && i < lines.length ? lines[i].yc - lines[i - 1].yc : Infinity);
    const full = lines.map((l) => !!(l.left && l.right));
    const isTight = lines.map((l, i) => i > 0 && full[i] && full[i - 1] && gap(i) < tight);
    const useTight = isTight.filter(Boolean).length < full.filter(Boolean).length / 2; // sonst ist die Liste einfach eng
    const joined = lines.map(() => false); // joined[i]: Zeile i gehört zu Zeile i - 1
    lines.forEach((l, i) => {
      if (useTight && isTight[i]) joined[i] = true;
      if (full[i]) return;
      if (gap(i + 1) < near && gap(i + 1) < gap(i) * 0.9) joined[i + 1] = true;
      else if (i > 0) joined[i] = true;
    });
    const pairs = [];
    lines.forEach((l, i) => {
      if (!joined[i]) pairs.push(['', '']);
      const p = pairs[pairs.length - 1];
      if (l.left) p[0] = p[0] ? `${p[0]} ${l.left}` : l.left;
      if (l.right) p[1] = p[1] ? `${p[1]} ${l.right}` : l.right;
    });
    return pairs;
  }

  // ---------- Konto: Sets von Gerät und Konto zusammenführen ----------

  // Gleiche Set-ID: die neuere Fassung (updated) gewinnt. Sets, die nur auf
  // einer Seite vorkommen, bleiben erhalten. Reihenfolge: zuletzt geändert zuerst.
  function mergeSets(local, remote) {
    const byId = new Map();
    for (const s of [...(remote || []), ...(local || [])]) {
      if (!s || typeof s.id !== 'string') continue;
      const have = byId.get(s.id);
      if (!have || (Number(s.updated) || 0) > (Number(have.updated) || 0)) byId.set(s.id, s);
    }
    return [...byId.values()].sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
  }

  // ---------- Altersabfrage und Cookie-Einstellungen ----------

  // Gespeicherte Antwort auf «Bist du 18 Jahre oder älter?»: 'adult' | 'minor' | null
  function parseAge(raw) {
    return raw === 'adult' || raw === 'minor' ? raw : null;
  }

  // Gespeicherte Cookie-Auswahl prüfen. Notwendiges ist immer an; optionale
  // Kategorien sind nur an, wenn sie ausdrücklich gewählt wurden.
  // Erhöhen, wenn sich ändert, wofür zugestimmt wird: dann fragt der Banner alle nochmal.
  // 2 = eigene Statistik eingeführt (vorher war keine aktiv), 3 = Uhrzeiten bei Konten, 4 = Gäste mit Nummer
  const CONSENT_VERSION = 4;

  function parseConsent(raw, categories = ['statistik']) {
    let obj = raw;
    if (typeof raw === 'string') {
      try { obj = JSON.parse(raw); } catch (e) { return null; }
    }
    if (!obj || typeof obj !== 'object') return null;
    // Ein Nein von Version 3 gilt weiter, nur wer zugestimmt hat, wird nochmal gefragt
    const stillNo = obj.v === 3 && categories.every((key) => obj[key] === false);
    if (obj.v !== CONSENT_VERSION && !stillNo) return null;
    const consent = { v: CONSENT_VERSION, at: typeof obj.at === 'string' ? obj.at : '' };
    for (const key of categories) consent[key] = obj[key] === true;
    return consent;
  }

  // choice: 'none' (alle ablehnen) | 'all' (alle akzeptieren) | { statistik: true, … } (Auswahl)
  function makeConsent(choice, categories = ['statistik'], now = new Date()) {
    const consent = { v: CONSENT_VERSION, at: now.toISOString() };
    for (const key of categories) {
      consent[key] = choice === 'all' ? true : choice === 'none' ? false : !!(choice && choice[key] === true);
    }
    return consent;
  }

  // ---------- Statistik ----------

  // „Statistik“ im Banner vorauswählen? Nur mit Schweizer Zeitzone, denn in der EU/im EWR
  // (auch Liechtenstein) zählt ein vorausgewähltes Häkchen nicht als Zustimmung.
  function statsPreselected(timeZone) {
    return timeZone === 'Europe/Zurich';
  }

  // Ungefähre Region aus der Zeitzone des Geräts (keine Ortung, keine IP-Adresse)
  function statsRegion(timeZone) {
    const zones = { 'Europe/Zurich': 'CH', 'Europe/Berlin': 'DE', 'Europe/Busingen': 'DE', 'Europe/Vienna': 'AT', 'Europe/Vaduz': 'LI' };
    const tz = String(timeZone || '');
    return Object.hasOwn(zones, tz) ? zones[tz] : tz.startsWith('Europe/') ? 'europe' : 'other';
  }

  function statsDevice(width, touch) {
    if (!touch) return 'desktop';
    return width < 700 ? 'mobile' : 'tablet';
  }

  // Seite für die Statistik: nur die Art der Seite, nie welches Set. null = nicht zählen.
  function statsPage(hash) {
    const view = String(hash || '').replace(/^#/, '').split('/')[1] || '';
    if (view === '') return 'home';
    if (view === 'datenschutz') return 'privacy';
    return ['new', 'set', 'edit', 'cards', 'learn', 'choice'].includes(view) ? view : null;
  }

  // Runde Obergrenze für die Achse: 1, 2, 5, 10, 20, 50, …
  function niceMax(n) {
    if (!(n > 1)) return 1;
    const p = 10 ** Math.floor(Math.log10(n));
    return [1, 2, 5, 10].map((f) => f * p).find((v) => v >= n);
  }

  // Dauer eines Besuchs, z. B. „12 Min.“ oder „1 Std. 5 Min.“
  function durationText(ms) {
    const min = Math.round(ms / 60000);
    if (!(min >= 1)) return 'unter 1 Min.';
    const h = Math.floor(min / 60);
    return [h ? `${h} Std.` : '', min % 60 ? `${min % 60} Min.` : ''].filter(Boolean).join(' ');
  }

  // Anteil in Prozent; kleine Werte nicht auf 0 runden
  function shareText(n, total) {
    const p = total > 0 ? (n / total) * 100 : 0;
    return p > 0 && p < 1 ? '< 1 %' : `${Math.round(p)} %`;
  }

  // ---------- Set teilen ----------

  // Nur Titel, Begriffe und Definitionen: kein Fortschritt, keine IDs
  function shareSetData(set) {
    return {
      app: 'free-quiz', version: 1, type: 'set',
      sets: [{ title: set.title, cards: set.cards.map((c) => ({ term: c.term, definition: c.definition })) }],
    };
  }

  // Ist die geteilte Kopie noch gleich wie das Set?
  function sameContent(a, b) {
    return a.title === b.title && a.cards.length === b.cards.length
      && a.cards.every((c, i) => c.term === b.cards[i].term && c.definition === b.cards[i].definition);
  }

  // Dateiname aus dem Titel: "Englisch Unit 3!" -> "englisch-unit-3"
  function fileSlug(title) {
    const slug = String(title || '').toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return slug || 'lernset';
  }

  const ID_RE = /^[a-z0-9]{4,40}$/i;

  // Fach eines Sets: kurzer Text oder leer
  const SUBJECT_MAX = 40;
  const cleanSubject = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, SUBJECT_MAX).trim() : '');

  // Farben für Fächer. Weisse Schrift ist auf allen gut lesbar. Gespeichert wird die Nummer:
  // Reihenfolge nicht ändern, neue nur hinten anhängen.
  const SUBJECT_COLORS = [
    ['Rot', '#d43a3a'], ['Orange', '#c2540a'], ['Ocker', '#946800'], ['Grün', '#1d8040'], ['Türkis', '#0b7f7a'],
    ['Hellblau', '#1f73c9'], ['Blau', '#4255ff'], ['Violett', '#8a45d6'], ['Pink', '#c93487'], ['Grau', '#667085'],
  ];
  const validColor = (n) => Number.isInteger(n) && n >= 0 && n < SUBJECT_COLORS.length;

  // Nummer der Farbe eines Fachs; ohne gespeicherte Farbe immer dieselbe, aus dem Namen berechnet
  function subjectColor(name, colors) {
    const key = cleanSubject(name).toLowerCase();
    if (colors && Object.prototype.hasOwnProperty.call(colors, key) && validColor(colors[key])) return colors[key];
    let sum = 0;
    for (const ch of key) sum = (sum * 31 + ch.codePointAt(0)) % 100003;
    return sum % SUBJECT_COLORS.length;
  }

  // Zufällige Farbe, möglichst eine, die noch kein Fach hat
  function randomColor(used = []) {
    const all = SUBJECT_COLORS.map((c, i) => i);
    const free = all.filter((i) => !used.includes(i));
    const from = free.length ? free : all;
    return from[Math.floor(Math.random() * from.length)];
  }

  // Alle Fächer der Sets, jedes einmal, alphabetisch („englisch“ und „Englisch“ sind dasselbe)
  // extra: gespeicherte Fächer, auch solche ohne Set
  function subjectList(sets, extra = []) {
    const byKey = new Map();
    for (const v of [...(Array.isArray(extra) ? extra : []), ...(sets || []).map((s) => s && s.subject)]) {
      const name = cleanSubject(v);
      if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
  }

  function sanitizeImport(json, existingIds = []) {
    const list = Array.isArray(json) ? json : json && Array.isArray(json.sets) ? json.sets : null;
    if (!list) throw new Error('Diese Datei ist keine Free-Quiz-Sicherung.');
    const usedSetIds = new Set(existingIds);
    return list
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const id = typeof s.id === 'string' && ID_RE.test(s.id) && !usedSetIds.has(s.id) ? s.id : uid();
        usedSetIds.add(id);
        const usedCardIds = new Set();
        const cards = (Array.isArray(s.cards) ? s.cards : [])
          .filter((c) => c && typeof c.term === 'string' && typeof c.definition === 'string'
            && c.term.trim() && c.definition.trim())
          .map((c) => {
            let cid = typeof c.id === 'string' && ID_RE.test(c.id) ? c.id : uid();
            while (usedCardIds.has(cid)) cid = uid();
            usedCardIds.add(cid);
            return {
              id: cid, term: c.term, definition: c.definition,
              progress: mergeFlash(c.progress, c.flash),
            };
          });
        const title = typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 120) : 'Ohne Titel';
        return {
          id,
          title,
          ...(cleanSubject(s.subject) ? { subject: cleanSubject(s.subject) } : {}),
          cards,
          created: Number(s.created) || Date.now(),
          updated: Number(s.updated) || Date.now(),
        };
      });
  }

  const api = {
    uid, shuffle, parseImport, normalize, levenshtein, checkAnswer,
    isKnown, applyResult, pickSession, setStats, validProgress, sanitizeImport,
    mergeFlash, markCard, cardState, parseAge, parseConsent, makeConsent, mergeSets,
    statsPreselected, statsRegion, statsDevice, statsPage, niceMax, durationText, shareText,
    cleanLines, looksLikeBlocks, splitBlocks, columnPairs, mergeLine, removeLine,
    insertLine, swapPair, shiftBoundary, pairsToCards,
    flashCounts, flashSession, flashCurrent, flashMark, flashUndo,
    flashRoundDone, flashAllKnown, flashNextRound,
    mcOptions, mcSession, cleanSubject, subjectList, SUBJECT_COLORS, subjectColor, randomColor, shareSetData, sameContent, fileSlug, layoutPairs,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FQ = api;
})(typeof window !== 'undefined' ? window : globalThis);
