/*
 * Free Quiz – Lernlogik
 * Reine Funktionen ohne Zugriff auf die Seite (DOM). Dadurch laufen sie
 * im Browser und in Node (für die Tests).
 */
(function (root) {
  'use strict';

  // Leitner-System: Jede Karte liegt in einer Box (0–5).
  // Richtig -> eine Box höher, falsch -> zurück in Box 0.
  // Je höher die Box, desto länger dauert es bis zur nächsten Wiederholung.
  const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
  const MAX_BOX = INTERVAL_DAYS.length - 1;
  const DAY_MS = 24 * 60 * 60 * 1000;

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

  // ---------- Wiederholung (Spaced Repetition) ----------

  function applyResult(progress, correct, now = Date.now()) {
    const p = progress || { box: 0, seen: 0 };
    const box = correct ? Math.min(p.box + 1, MAX_BOX) : 0;
    return { box, due: now + INTERVAL_DAYS[box] * DAY_MS, seen: (p.seen || 0) + 1 };
  }

  function isDue(card, now = Date.now()) {
    return !card.progress || card.progress.due <= now;
  }

  const boxOf = (card) => (card.progress ? card.progress.box : 0);

  // Wählt die Karten für eine Lernrunde: zuerst fällige (niedrige Box zuerst),
  // dann die, die bald wieder dran wären.
  function pickSession(cards, { size = 10, now = Date.now(), rand = Math.random } = {}) {
    const ranked = shuffle(cards, rand).sort((a, b) => {
      const dueA = isDue(a, now);
      const dueB = isDue(b, now);
      if (dueA !== dueB) return dueA ? -1 : 1;
      if (dueA) return boxOf(a) - boxOf(b);
      return a.progress.due - b.progress.due;
    });
    return shuffle(ranked.slice(0, size), rand).map((c) => c.id);
  }

  // Multiple Choice: richtige Antwort + bis zu (count-1) verschiedene falsche
  function buildChoices(correct, pool, count = 4, rand = Math.random) {
    const seen = new Set([normalize(correct)]);
    const distractors = [];
    for (const option of shuffle(pool, rand)) {
      const key = normalize(option);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      distractors.push(option);
      if (distractors.length >= count - 1) break;
    }
    return shuffle([correct, ...distractors], rand);
  }

  function setStats(cards, now = Date.now()) {
    const s = { total: cards.length, new: 0, learning: 0, known: 0, due: 0 };
    for (const c of cards) {
      if (!c.progress) s.new++;
      else if (c.progress.box >= 3) s.known++;
      else s.learning++;
      if (isDue(c, now)) s.due++;
    }
    return s;
  }

  // ---------- Sicherung laden (Datei kommt von außen -> alles prüfen) ----------

  const ID_RE = /^[a-z0-9]{4,40}$/i;

  function validProgress(p) {
    if (!p || typeof p !== 'object') return null;
    const box = Math.max(0, Math.min(MAX_BOX, Math.floor(Number(p.box)) || 0));
    return { box, due: Number(p.due) || 0, seen: Math.max(0, Math.floor(Number(p.seen)) || 0) };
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
            return { id: cid, term: c.term, definition: c.definition, progress: validProgress(c.progress) };
          });
        const title = typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 120) : 'Ohne Titel';
        return {
          id,
          title,
          cards,
          created: Number(s.created) || Date.now(),
          updated: Number(s.updated) || Date.now(),
        };
      });
  }

  const api = {
    INTERVAL_DAYS, MAX_BOX, DAY_MS,
    uid, shuffle, parseImport, normalize, levenshtein, checkAnswer,
    applyResult, isDue, pickSession, buildChoices, setStats, sanitizeImport,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FQ = api;
})(typeof window !== 'undefined' ? window : globalThis);
