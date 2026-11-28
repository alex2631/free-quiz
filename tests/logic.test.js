const test = require('node:test');
const assert = require('node:assert/strict');
const FQ = require('../js/logic.js');

const DAY = FQ.DAY_MS;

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

test('applyResult: richtig steigt eine Box, falsch zurück auf 0', () => {
  const now = 1_000_000;
  const p1 = FQ.applyResult(null, true, now);
  assert.deepEqual(p1, { box: 1, due: now + 1 * DAY, seen: 1 });
  const p2 = FQ.applyResult(p1, true, now);
  assert.deepEqual(p2, { box: 2, due: now + 3 * DAY, seen: 2 });
  const p3 = FQ.applyResult(p2, false, now);
  assert.deepEqual(p3, { box: 0, due: now, seen: 3 });
});

test('applyResult bleibt bei der höchsten Box', () => {
  const p = FQ.applyResult({ box: FQ.MAX_BOX, due: 0, seen: 9 }, true, 0);
  assert.equal(p.box, FQ.MAX_BOX);
});

test('pickSession nimmt fällige Karten zuerst, niedrige Box zuerst', () => {
  const now = 100 * DAY;
  const cards = [
    { id: 'later', progress: { box: 3, due: now + 5 * DAY } },
    { id: 'soon', progress: { box: 2, due: now + 1 * DAY } },
    { id: 'dueHigh', progress: { box: 4, due: now - DAY } },
    { id: 'new', progress: null },
    { id: 'dueLow', progress: { box: 1, due: now - DAY } },
  ];
  const picked = FQ.pickSession(cards, { size: 3, now });
  assert.deepEqual(new Set(picked), new Set(['new', 'dueLow', 'dueHigh']));
  const picked4 = FQ.pickSession(cards, { size: 4, now });
  assert.ok(picked4.includes('soon') && !picked4.includes('later'));
});

test('buildChoices enthält die richtige Antwort und keine Duplikate', () => {
  const pool = ['dog', 'cat', 'Cat', 'house', 'tree', 'book'];
  for (let i = 0; i < 20; i++) {
    const choices = FQ.buildChoices('cat', pool, 4);
    assert.equal(choices.length, 4);
    assert.ok(choices.includes('cat'));
    assert.equal(new Set(choices.map(FQ.normalize)).size, 4);
  }
  assert.equal(FQ.buildChoices('a', ['a', 'b'], 4).length, 2);
});

test('setStats zählt neu, am Lernen, sitzt und fällig', () => {
  const now = 10 * DAY;
  const st = FQ.setStats([
    { progress: null },
    { progress: { box: 1, due: now - 1 } },
    { progress: { box: 4, due: now + DAY } },
  ], now);
  assert.deepEqual(st, { total: 3, new: 1, learning: 1, known: 1, due: 2 });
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
  assert.deepEqual(sets[0].cards[0].progress, { box: FQ.MAX_BOX, due: 0, seen: 0 });
  assert.match(sets[1].id, /^[a-z0-9]+$/i);
  assert.equal(sets[1].title, 'Ohne Titel');
  assert.deepEqual(sets[1].cards, []);
  assert.throws(() => FQ.sanitizeImport({ foo: 1 }));
});
