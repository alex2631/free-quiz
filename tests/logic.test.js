const test = require('node:test');
const assert = require('node:assert/strict');
const FQ = require('../js/logic.js');


test('parseImport erkennt verschiedene Trennzeichen und meldet ungültige Zeilen', () => {
  const text = 'das Haus - the house\nder Hund;the dog\nlernen\tto learn\n\nkaputt\n die Katze = the cat ';
  const { cards, skipped } = FQ.parseImport(text);
  assert.deepEqual(cards, [
    { term: 'das Haus', definition: 'the house' },
    { term: 'der Hund', definition: 'the dog' },
    { term: 'lernen', definition: 'to learn' },
    { term: 'die Katze', definition: 'the cat' },
  ]);
  assert.deepEqual(skipped, [5]);
});

test('parseImport lässt Bindestriche in Wörtern in Ruhe', () => {
  const { cards } = FQ.parseImport('die E-Mail - the e-mail');
  assert.deepEqual(cards, [{ term: 'die E-Mail', definition: 'the e-mail' }]);
});

test('checkAnswer ignoriert Groß/Klein, Satzzeichen und Leerzeichen', () => {
  assert.equal(FQ.checkAnswer('  The House! ', 'the house'), 'correct');
  assert.equal(FQ.checkAnswer('to go went gone', 'to go, went, gone'), 'correct');
  assert.equal(FQ.checkAnswer('Straße', 'straße'), 'correct');
});

test('checkAnswer akzeptiert Alternativen mit /', () => {
  assert.equal(FQ.checkAnswer('quick', 'fast / quick'), 'correct');
  assert.equal(FQ.checkAnswer('fast', 'fast / quick'), 'correct');
});

test('checkAnswer erkennt kleine Tippfehler als "fast richtig"', () => {
  assert.equal(FQ.checkAnswer('hous', 'house'), 'almost');
  assert.equal(FQ.checkAnswer('schmetterlnig', 'Schmetterling'), 'almost');
  assert.equal(FQ.checkAnswer('car', 'cat'), 'wrong'); // kurze Wörter: kein Spielraum
  assert.equal(FQ.checkAnswer('', 'cat'), 'wrong');
  assert.equal(FQ.checkAnswer('dog', 'house'), 'wrong');
});

test('applyResult: beim ersten Versuch richtig = gekonnt', () => {
  assert.deepEqual(FQ.applyResult(null, true), { known: true, seen: 1 });
  assert.deepEqual(FQ.applyResult(null, false), { known: false, seen: 1 });
});

test('applyResult: erst falsch, dann in derselben Runde richtig = noch nicht gekonnt', () => {
  const wrong = FQ.applyResult(null, false);
  const later = FQ.applyResult(wrong, true, false);
  assert.deepEqual(later, { known: false, seen: 2 });
  // in der nächsten Runde beim ersten Versuch richtig -> gekonnt
  assert.equal(FQ.applyResult(later, true, true).known, true);
});

test('pickSession: gekonnte Karten kommen nicht mehr dran', () => {
  const cards = [];
  for (let i = 0; i < 200; i++) cards.push({ id: 'k' + i, progress: { known: true, seen: 1 } });
  cards.push({ id: 'neu1', progress: null }, { id: 'neu2', progress: null }, { id: 'falsch', progress: { known: false, seen: 2 } });
  const picked = FQ.pickSession(cards, { size: 10 });
  assert.deepEqual([...picked].sort(), ['falsch', 'neu1', 'neu2']);
  assert.deepEqual(FQ.pickSession(cards.slice(0, 200)), []); // alles gekonnt
});

test('pickSession: schon mal falsche Karten vor neuen, höchstens size Stück', () => {
  const cards = [];
  for (let i = 0; i < 20; i++) cards.push({ id: 'n' + i, progress: null });
  for (let i = 0; i < 4; i++) cards.push({ id: 'w' + i, progress: { known: false, seen: 1 } });
  const picked = FQ.pickSession(cards, { size: 10 });
  assert.equal(picked.length, 10);
  ['w0', 'w1', 'w2', 'w3'].forEach((id) => assert.ok(picked.includes(id)));
});

test('setStats zählt neu, am Lernen und gekonnt', () => {
  const st = FQ.setStats([
    { progress: null },
    { progress: { known: false, seen: 1 } },
    { progress: { known: true, seen: 1 } },
  ]);
  assert.deepEqual(st, { total: 3, new: 1, learning: 1, known: 1 });
});

test('validProgress übernimmt alte Daten mit Box', () => {
  assert.deepEqual(FQ.validProgress({ box: 0, due: 5, seen: 3 }), { known: false, seen: 3 });
  assert.deepEqual(FQ.validProgress({ box: 3, seen: 1 }), { known: true, seen: 1 });
  assert.equal(FQ.validProgress(null), null);
});

test('sanitizeImport prüft fremde Daten und vergibt neue IDs bei Konflikten', () => {
  const json = {
    sets: [
      { id: 'abcd1234', title: '  Englisch ', cards: [
        { id: 'c1c1', term: 'a', definition: 'b', progress: { box: 99, due: 'x' } },
        { id: 'c1c1', term: 'c', definition: 'd' },
        { term: 'nur Begriff' },
        { term: '', definition: 'leer' },
      ] },
      { id: '../evil"><script>', title: 42, cards: 'nope' },
      null,
    ],
  };
  const sets = FQ.sanitizeImport(json, ['abcd1234']);
  assert.equal(sets.length, 2);
  assert.notEqual(sets[0].id, 'abcd1234');
  assert.equal(sets[0].title, 'Englisch');
  assert.equal(sets[0].cards.length, 2);
  assert.notEqual(sets[0].cards[0].id, sets[0].cards[1].id);
  assert.deepEqual(sets[0].cards[0].progress, { known: true, seen: 0 }); // alte Box-Daten
  assert.match(sets[1].id, /^[a-z0-9]+$/i);
  assert.equal(sets[1].title, 'Ohne Titel');
  assert.deepEqual(sets[1].cards, []);
  assert.throws(() => FQ.sanitizeImport({ foo: 1 }));
});

test('flashCounts zählt nach dem gemeinsamen Fortschritt', () => {
  const k = { known: true, seen: 1 };
  const l = { known: false, seen: 2 };
  const c = FQ.flashCounts([{ progress: k }, { progress: l }, { progress: l }, {}, { progress: null }]);
  assert.deepEqual(c, { known: 1, learning: 2, unseen: 2 });
  assert.deepEqual([{ progress: k }, { progress: l }, {}].map(FQ.cardState), ['known', 'learning', 'new']);
});

test('markCard: Karteikarten und Multiple Choice setzen denselben Fortschritt', () => {
  assert.deepEqual(FQ.markCard(null, true), { known: true, seen: 1 });
  assert.deepEqual(FQ.markCard({ known: true, seen: 3 }, false), { known: false, seen: 4 });
  assert.deepEqual(FQ.markCard({ known: false, seen: 1 }, true), { known: true, seen: 2 });
});

test('mergeFlash übernimmt alte Karteikarten-Stapel in den Fortschritt', () => {
  assert.deepEqual(FQ.mergeFlash(null, 'known'), { known: true, seen: 1 });
  assert.deepEqual(FQ.mergeFlash({ known: false, seen: 4 }, 'known'), { known: true, seen: 4 });
  assert.deepEqual(FQ.mergeFlash(null, 'learning'), { known: false, seen: 1 });
  assert.deepEqual(FQ.mergeFlash({ known: true, seen: 2 }, 'learning'), { known: true, seen: 2 });
  assert.equal(FQ.mergeFlash(null, null), null);
  assert.equal(FQ.mergeFlash(null, 'quatsch'), null);
});

test('Karteikarten-Schleife: nicht gekonnte Karten kommen so lange wieder, bis alle sitzen', () => {
  const s = FQ.flashSession(['a', 'b', 'c', 'd']);
  // Runde 1: a, c gekonnt – b, d noch nicht
  ['known', 'learning', 'known', 'learning'].forEach((st) => FQ.flashMark(s, st));
  assert.ok(FQ.flashRoundDone(s));
  assert.ok(!FQ.flashAllKnown(s));
  assert.deepEqual(s.learning, ['b', 'd']);

  FQ.flashNextRound(s);
  assert.equal(s.round, 2);
  assert.equal(s.knownBefore, 2);
  assert.deepEqual([...s.queue].sort(), ['b', 'd']);

  // Runde 2: eine gekonnt, eine nicht
  const [first, second] = s.queue;
  FQ.flashMark(s, 'known');
  FQ.flashMark(s, 'learning');
  FQ.flashNextRound(s);
  assert.deepEqual(s.queue, [second]);
  assert.equal(s.knownBefore, 3);
  assert.notEqual(first, second);

  // Runde 3: letzte gekonnt -> fertig
  FQ.flashMark(s, 'known');
  assert.ok(FQ.flashAllKnown(s));
  assert.equal(s.knownBefore + s.known.length, s.total);
  assert.equal(FQ.flashMark(s, 'known'), null); // nichts mehr übrig
});

test('flashUndo nimmt die letzte Einordnung zurück', () => {
  const s = FQ.flashSession(['a', 'b']);
  FQ.flashMark(s, 'known', null);
  FQ.flashMark(s, 'learning', 'known');
  const last = FQ.flashUndo(s);
  assert.deepEqual(last, { id: 'b', status: 'learning', prev: 'known' });
  assert.equal(FQ.flashCurrent(s), 'b');
  assert.deepEqual(s.learning, []);
  assert.deepEqual(s.known, ['a']);
  FQ.flashUndo(s);
  assert.equal(FQ.flashUndo(s), null);
  assert.equal(s.pos, 0);
});

test('sanitizeImport übernimmt alte Karteikarten-Stapel in den Fortschritt', () => {
  const [set] = FQ.sanitizeImport({ sets: [{ cards: [
    { term: 'a', definition: 'b', flash: 'known' },
    { term: 'c', definition: 'd', flash: 'quatsch' },
  ] }] });
  assert.deepEqual(set.cards[0].progress, { known: true, seen: 1 });
  assert.equal(set.cards[1].progress, null);
  assert.ok(!('flash' in set.cards[0]));
});

// ---------- Import aus zwei Spalten (Text aus PowerToys Text Extractor) ----------

const fs = require('node:fs');
const path = require('node:path');
const extractorText = fs.readFileSync(path.join(__dirname, 'fixtures', 'text-extractor.txt'), 'utf8');

test('looksLikeBlocks erkennt "erst Begriffe, dann Definitionen"', () => {
  assert.equal(FQ.looksLikeBlocks(extractorText), true);
  assert.equal(FQ.looksLikeBlocks('das Haus - the house\nder Hund; the dog'), false);
});

test('splitBlocks teilt in der Mitte und ignoriert Leerzeilen', () => {
  const { terms, defs } = FQ.splitBlocks(extractorText);
  assert.equal(terms.length, 46);
  assert.equal(defs.length, 45);
  assert.equal(terms[0], 'boss');
  assert.equal(terms[45], 'burst');
  assert.equal(defs[0], 'Chef');
});

test('columnPairs markiert die vermutliche Fortsetzungszeile', () => {
  const { terms, defs } = FQ.splitBlocks(extractorText);
  const rows = FQ.columnPairs(terms, defs);
  const flagged = rows.map((r, i) => (r.termCont ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(flagged.map((i) => terms[i]), ['manner']);
});

test('mit Verbinden und Tauschen wird der Beispieltext komplett richtig', () => {
  let { terms, defs } = FQ.splitBlocks(extractorText);
  terms = FQ.mergeLine(terms, terms.indexOf('manner'));
  ({ terms, defs } = FQ.swapPair(terms, defs, terms.indexOf('aktuell')));
  const cards = FQ.pairsToCards(terms, defs);
  assert.equal(cards.length, 45);
  const byTerm = Object.fromEntries(cards.map((c) => [c.term, c.definition]));
  assert.equal(byTerm.boss, 'Chef');
  assert.equal(byTerm['recent, topical'], 'aktuell');
  assert.equal(byTerm['species; way to do sth; manner'], 'Art');
  assert.equal(byTerm['as good as gold'], 'sehr brav');
  assert.equal(byTerm.burst, 'explodieren, platzen');
});

test('Spaltenwerkzeuge: löschen, einfügen, Grenze verschieben', () => {
  assert.deepEqual(FQ.removeLine(['a', 'b', 'c'], 1), ['a', 'c']);
  assert.deepEqual(FQ.insertLine(['a', 'b'], 1), ['a', '', 'b']);
  assert.deepEqual(FQ.insertLine(['a'], 3), ['a', '', '', '']);
  assert.deepEqual(FQ.mergeLine(['a', 'b'], 0), ['a', 'b']);
  assert.deepEqual(FQ.shiftBoundary(['a', 'b'], ['c'], -1), { terms: ['a'], defs: ['b', 'c'] });
  assert.deepEqual(FQ.shiftBoundary(['a'], ['b', 'c'], 1), { terms: ['a', 'b'], defs: ['c'] });
  assert.deepEqual(FQ.swapPair(['a'], [], 1), { terms: ['a', ''], defs: ['', ''] });
  assert.deepEqual(FQ.pairsToCards(['a', 'b', ''], ['1', '', '3']), [{ term: 'a', definition: '1' }]);
});

test('mcOptions: richtige Antwort plus 3 verschiedene falsche aus dem Set', () => {
  const cards = ['a', 'b', 'c', 'd', 'e', 'f'].map((x, i) => ({ id: 'id' + i, term: x, definition: x.toUpperCase() }));
  for (let n = 0; n < 20; n++) {
    const opts = FQ.mcOptions(cards, cards[2], 'definition');
    assert.equal(opts.length, 4);
    assert.ok(opts.includes('C'));
    assert.equal(new Set(opts).size, 4);
    opts.forEach((o) => assert.ok(cards.some((c) => c.definition === o)));
  }
});

test('mcOptions: kleine Sets und doppelte Antworten', () => {
  const cards = [
    { id: 'aa11', term: 'also', definition: 'auch' },
    { id: 'bb22', term: 'too', definition: 'Auch' },
    { id: 'cc33', term: 'art', definition: 'Kunst' },
  ];
  const opts = FQ.mcOptions(cards, cards[0], 'definition');
  assert.deepEqual(opts.slice().sort(), ['Kunst', 'auch']);
  assert.deepEqual(FQ.mcOptions(cards, cards[2], 'term').sort(), ['also', 'art', 'too']);
});

test('mcSession mischt und begrenzt die Anzahl', () => {
  const cards = Array.from({ length: 30 }, (_, i) => ({ id: 'c' + i, term: 't' + i, definition: 'd' + i }));
  assert.equal(FQ.mcSession(cards).length, 30);
  const ten = FQ.mcSession(cards, { size: 10 });
  assert.equal(ten.length, 10);
  assert.equal(new Set(ten).size, 10);
  assert.equal(FQ.mcSession(cards.slice(0, 5), { size: 10 }).length, 5);
});

test('shareSetData verschickt nur Begriffe und Definitionen, ohne Fortschritt', () => {
  const set = {
    id: 'set12345', title: 'Englisch Unit 3', created: 1, updated: 2,
    cards: [
      { id: 'card1111', term: 'boss', definition: 'Chef', progress: { known: true, seen: 3 }, flash: 'known' },
      { id: 'card2222', term: 'wall', definition: 'Wand', progress: null, flash: 'learning' },
    ],
  };
  const payload = FQ.shareSetData(set);
  assert.deepEqual(payload.sets, [{ title: 'Englisch Unit 3', cards: [
    { term: 'boss', definition: 'Chef' }, { term: 'wall', definition: 'Wand' },
  ] }]);
  const [loaded] = FQ.sanitizeImport(JSON.parse(JSON.stringify(payload)), ['set12345']);
  assert.equal(loaded.title, 'Englisch Unit 3');
  assert.equal(loaded.cards.length, 2);
  loaded.cards.forEach((c) => { assert.equal(c.progress, null); assert.ok(!('flash' in c)); });
});

test('Fächer: einmalig, sortiert, bleiben in der Sicherung, werden nicht geteilt', () => {
  const sets = [{ subject: 'Englisch' }, { subject: ' englisch ' }, { subject: 'Bio' }, { subject: '' }, {}, { subject: 5 }];
  assert.deepEqual(FQ.subjectList(sets), ['Bio', 'Englisch']);
  assert.deepEqual(FQ.subjectList(null), []);
  assert.deepEqual(FQ.subjectList(sets, ['Mathe', 'ENGLISCH', 7, '']), ['Bio', 'ENGLISCH', 'Mathe']);
  assert.deepEqual(FQ.subjectList(sets, 'kaputt'), ['Bio', 'Englisch']);
  assert.equal(FQ.cleanSubject('x'.repeat(100)).length, 40);
  const cards = [{ term: 'a', definition: 'b' }];
  const [a, b, c] = FQ.sanitizeImport({ sets: [{ subject: ' Bio ', cards }, { subject: { x: 1 }, cards }, { cards }] });
  assert.equal(a.subject, 'Bio');
  assert.ok(!('subject' in b) && !('subject' in c));
  assert.ok(!('subject' in FQ.shareSetData({ title: 'T', subject: 'Bio', cards }).sets[0]));
});

test('Fachfarben: gespeicherte gilt, sonst feste aus dem Namen, zufällige möglichst unbenutzt', () => {
  assert.equal(FQ.SUBJECT_COLORS.length, 10);
  assert.equal(FQ.subjectColor(' Englisch ', { englisch: 3 }), 3);
  const auto = FQ.subjectColor('Bio', {});
  assert.ok(auto >= 0 && auto < 10);
  for (const bad of [null, { bio: 99 }, { bio: 'rot' }, { bio: -1 }]) assert.equal(FQ.subjectColor('BIO', bad), auto);
  assert.ok(Number.isInteger(FQ.subjectColor('constructor', {})));
  assert.equal(FQ.randomColor([0, 1, 2, 3, 4, 5, 6, 8, 9]), 7);
  assert.ok(FQ.randomColor([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) < 10);
});

test('fileSlug macht aus dem Titel einen Dateinamen', () => {
  assert.equal(FQ.fileSlug('Englisch Unit 3!'), 'englisch-unit-3');
  assert.equal(FQ.fileSlug('Französisch: Übungen'), 'franzoesisch-uebungen');
  assert.equal(FQ.fileSlug('Café'), 'cafe');
  assert.equal(FQ.fileSlug('???'), 'lernset');
});

// Hilfsfunktion: Textstücke mit Position wie aus einem PDF, eine Zeile pro Eintrag
function fakeWords(rows, { leftX = 50, rightX = 400, lineH = 30, charW = 10 } = {}) {
  const words = [];
  rows.forEach(([left, right], i) => {
    const y = 100 + i * lineH * 1.5;
    for (const [text, startX] of [[left, leftX], [right, rightX]]) {
      if (!text) continue;
      let x = startX;
      for (const w of text.split(' ')) {
        words.push({ text: w, x0: x, y0: y + (i % 2), x1: x + w.length * charW, y1: y + lineH });
        x += (w.length + 1) * charW;
      }
    }
  });
  return words;
}

test('layoutPairs erkennt zwei Spalten und ordnet Paare zu', () => {
  const res = FQ.layoutPairs(fakeWords([
    ['boss', 'Chef'], ['dung, manure', 'Mist'], ['as good as gold', 'sehr brav'], ['brother-in-law', 'Schwager'],
  ]));
  assert.equal(res.columns, true);
  assert.deepEqual(res.pairs, [
    ['boss', 'Chef'], ['dung, manure', 'Mist'], ['as good as gold', 'sehr brav'], ['brother-in-law', 'Schwager'],
  ]);
});

test('layoutPairs hängt umgebrochene Definitionen an die Zeile darüber', () => {
  const res = FQ.layoutPairs(fakeWords([
    ['affect', 'betreffen, sich auswirken auf,'], ['', 'beeinflussen'], ['ahead', 'voraus'],
  ]));
  assert.deepEqual(res.pairs, [['affect', 'betreffen, sich auswirken auf, beeinflussen'], ['ahead', 'voraus']]);
});

test('layoutPairs ohne Spalten liefert die Zeilen als Text', () => {
  const words = fakeWords([['boss - Chef', ''], ['brother-in-law - Schwager', ''], ['wall - Wand', '']]);
  const res = FQ.layoutPairs(words);
  assert.equal(res.columns, false);
  assert.deepEqual(res.lines, ['boss - Chef', 'brother-in-law - Schwager', 'wall - Wand']);
  assert.deepEqual(FQ.layoutPairs([]), { columns: false, lines: [] });
});

test('layoutPairs hängt einen Titel über der Liste nicht an die erste Karte', () => {
  const words = fakeWords([['boss', 'Chef'], ['wall', 'Wand'], ['cow', 'Kuh']], { lineH: 12 });
  words.push({ text: 'Vocabulaire du récit', x0: 50, x1: 250, y0: 50, y1: 62 });
  assert.deepEqual(FQ.layoutPairs(words).pairs, [['Vocabulaire du récit', ''], ['boss', 'Chef'], ['wall', 'Wand'], ['cow', 'Kuh']]);
});

// Eine Seite „Drucken → groß“ von Quizlet: zentrierte Spalten, Kopfzeile, Seitenzahl.
// cells: [links, rechts, Höhe]; mehrzeilige Zellen als Array
function quizletPage(cells) {
  const at = (text, xc, y, h = 24, w = text.length * 8.5) => ({ text, x0: xc - w / 2, x1: xc + w / 2, y0: y - h, y1: y });
  const words = [at('Leçon 1 - Entrée et Atelier A', 245, 33, 16, 359), at('Lerne online unter https://quizlet.com/_abc', 152, 51, 12, 174)];
  for (const [left, right, y] of cells) {
    [[left, 159], [right, 449]].forEach(([cell, xc]) => {
      const list = [].concat(cell);
      list.forEach((t, i) => words.push(at(t, xc, y + (i - (list.length - 1) / 2) * 33, 24, Math.min(279, t.length * 8.5))));
    });
  }
  words.push(at('1 / 6', 306, 770, 8, 12));
  return words;
}

test('layoutPairs liest Quizlet-Listen: Kopf weg, schmale Lücke, Titel', () => {
  const res = FQ.layoutPairs(quizletPage([
    ['une route', 'eine (Land)Strasse', 89], ['un représentant, une représentante', 'ein Vertreter/eine Vertreterin', 132],
    ['en route pour', 'auf dem Weg nach/in...; auf nach/in...', 176], ["l'Allemagne (f) - en Allemagne", 'Deutschland, nach / in Deutschland', 220],
  ]));
  assert.equal(res.columns, true);
  assert.equal(res.title, 'Leçon 1 - Entrée et Atelier A');
  assert.deepEqual(res.pairs, [
    ['une route', 'eine (Land)Strasse'], ['un représentant, une représentante', 'ein Vertreter/eine Vertreterin'],
    ['en route pour', 'auf dem Weg nach/in...; auf nach/in...'], ["l'Allemagne (f) - en Allemagne", 'Deutschland, nach / in Deutschland'],
  ]);
  assert.deepEqual(FQ.layoutPairs(quizletPage([['mamie (f)', 'Oma, Omi', 89]])).pairs, [['mamie (f)', 'Oma, Omi']]);
  assert.deepEqual(FQ.layoutPairs(quizletPage([])).lines, []);
});

test('layoutPairs setzt mehrzeilige Quizlet-Karten richtig zusammen', () => {
  const res = FQ.layoutPairs(quizletPage([
    ['au bord de qc', 'am Rande von etw.', 89], ['la seconde', ['die 10. Klasse', '(auf dem Lycée)'], 149],
    ['drei', ['eins', 'zwei', 'drei'], 242], [['links a', 'links b'], ['rechts a', 'rechts b'], 335],
    [['viel Text', 'links'], 'kurz', 412], ['Ende', 'fin', 472], ['noch', 'encore', 516],
  ]));
  assert.deepEqual(res.pairs, [
    ['au bord de qc', 'am Rande von etw.'], ['la seconde', 'die 10. Klasse (auf dem Lycée)'], ['drei', 'eins zwei drei'],
    ['links a links b', 'rechts a rechts b'], ['viel Text links', 'kurz'], ['Ende', 'fin'], ['noch', 'encore'],
  ]);
});

test('pickSession mit includeKnown nimmt auch gekonnte Karten, die kommen zuletzt', () => {
  const cards = [
    { id: 'k1', progress: { known: true, seen: 1 } },
    { id: 'k2', progress: { known: true, seen: 1 } },
    { id: 'l1', progress: { known: false, seen: 2 } },
    { id: 'n1', progress: null },
  ];
  assert.deepEqual(FQ.pickSession(cards, { size: 10 }).sort(), ['l1', 'n1']);
  assert.deepEqual(FQ.pickSession(cards, { size: 10, includeKnown: true }).sort(), ['k1', 'k2', 'l1', 'n1']);
  // Bei kleiner Runde zuerst die nicht gekonnten
  assert.deepEqual(FQ.pickSession(cards, { size: 2, includeKnown: true }).sort(), ['l1', 'n1']);
});

test('parseAge akzeptiert nur adult oder minor', () => {
  assert.equal(FQ.parseAge('adult'), 'adult');
  assert.equal(FQ.parseAge('minor'), 'minor');
  assert.equal(FQ.parseAge(null), null);
  assert.equal(FQ.parseAge('ja'), null);
});

test('makeConsent: ablehnen, akzeptieren und Auswahl', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  assert.deepEqual(FQ.makeConsent('none', ['statistik'], now), { v: 4, at: '2026-12-14T10:00:00.000Z', statistik: false });
  assert.deepEqual(FQ.makeConsent('all', ['statistik'], now), { v: 4, at: '2026-12-14T10:00:00.000Z', statistik: true });
  assert.equal(FQ.makeConsent({ statistik: true }, ['statistik'], now).statistik, true);
  assert.equal(FQ.makeConsent({ statistik: 'ja' }, ['statistik'], now).statistik, false); // nur echtes true zählt
  assert.equal(FQ.makeConsent({}, ['statistik'], now).statistik, false);
});

test('parseConsent prüft gespeicherte Auswahl, nichts ist voreingestellt', () => {
  const saved = JSON.stringify(FQ.makeConsent('all'));
  assert.equal(FQ.parseConsent(saved).statistik, true);
  assert.equal(FQ.parseConsent('{"v":4}').statistik, false);
  assert.equal(FQ.parseConsent('kaputt'), null);
  assert.equal(FQ.parseConsent('{"v":1,"statistik":true}'), null);
  assert.equal(FQ.parseConsent('{"v":2,"statistik":true}'), null); // vor den Uhrzeiten: nochmal fragen
  assert.equal(FQ.parseConsent('{"v":3,"statistik":true}'), null); // vor den Gästen mit Nummer: nochmal fragen
  assert.equal(FQ.parseConsent('{"v":3,"statistik":false}').statistik, false); // ein Nein bleibt ein Nein
  assert.equal(FQ.parseConsent('{"v":3}'), null);
  assert.equal(FQ.parseConsent(null), null);
});

test('mergeSets: neuere Fassung gewinnt, nichts geht verloren', () => {
  const local = [{ id: 'a', title: 'A neu', updated: 5 }, { id: 'b', title: 'B', updated: 1 }];
  const remote = [{ id: 'a', title: 'A alt', updated: 3 }, { id: 'c', title: 'C', updated: 9 }];
  const merged = FQ.mergeSets(local, remote);
  assert.deepEqual(merged.map((s) => s.title), ['C', 'A neu', 'B']);
  assert.equal(FQ.mergeSets([{ id: 'x', title: 'lokal', updated: 1 }], [{ id: 'x', title: 'Konto', updated: 2 }])[0].title, 'Konto');
  assert.deepEqual(FQ.mergeSets([], null), []);
});

test('Statistik: Vorauswahl nur in der Schweiz, Region aus der Zeitzone', () => {
  assert.equal(FQ.statsPreselected('Europe/Zurich'), true);
  for (const tz of ['Europe/Berlin', 'Europe/Vaduz', 'America/New_York', '']) assert.equal(FQ.statsPreselected(tz), false);
  assert.equal(FQ.statsRegion('Europe/Zurich'), 'CH');
  assert.equal(FQ.statsRegion('Europe/Berlin'), 'DE');
  assert.equal(FQ.statsRegion('Europe/Paris'), 'europe');
  assert.equal(FQ.statsRegion('Asia/Tokyo'), 'other');
  assert.equal(FQ.statsRegion('constructor'), 'other');
  assert.equal(FQ.statsRegion(undefined), 'other');
});

test('Statistik: Seitenart ohne Set-ID, eigene Statistik-Seite zählt nicht', () => {
  assert.equal(FQ.statsPage(''), 'home');
  assert.equal(FQ.statsPage('#/'), 'home');
  assert.equal(FQ.statsPage('#/cards/abc123'), 'cards');
  assert.equal(FQ.statsPage('#/datenschutz'), 'privacy');
  assert.equal(FQ.statsPage('#/statistik'), null);
  assert.equal(FQ.statsPage('#/quatsch'), null);
});

test('Statistik: Gerät und runde Achse', () => {
  assert.equal(FQ.statsDevice(390, true), 'mobile');
  assert.equal(FQ.statsDevice(820, true), 'tablet');
  assert.equal(FQ.statsDevice(500, false), 'desktop');
  assert.deepEqual([0, 1, 2, 3, 7, 12, 50, 51].map(FQ.niceMax), [1, 1, 2, 5, 10, 20, 50, 100]);
});

test('durationText und shareText', () => {
  assert.equal(FQ.durationText(20000), 'unter 1 Min.');
  assert.equal(FQ.durationText(12 * 60000), '12 Min.');
  assert.equal(FQ.durationText(60 * 60000), '1 Std.');
  assert.equal(FQ.durationText(65 * 60000), '1 Std. 5 Min.');
  assert.equal(FQ.shareText(3, 4), '75 %');
  assert.equal(FQ.shareText(1, 500), '< 1 %');
  assert.equal(FQ.shareText(0, 0), '0 %');
});

test('sameContent erkennt Änderungen an der geteilten Kopie', () => {
  const a = { title: 'A', cards: [{ term: 'x', definition: 'y' }] };
  assert.equal(FQ.sameContent(a, { title: 'A', cards: [{ definition: 'y', term: 'x' }] }), true);
  assert.equal(FQ.sameContent(a, { title: 'B', cards: a.cards }), false);
  assert.equal(FQ.sameContent(a, { title: 'A', cards: [] }), false);
  assert.equal(FQ.sameContent(a, { title: 'A', cards: [{ term: 'x', definition: 'z' }] }), false);
});
