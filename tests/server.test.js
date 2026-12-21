// Test-Backend: Registrieren, Anmelden, Speichern, Konflikt, Abmelden, Konto löschen
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fq-server-'));
process.env.FQ_DATA_DIR = dir;
const { server } = require('../server/server.js');

let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function call(method, route, body, token) {
  const res = await fetch(`${base}/api/${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

test('ganzer Ablauf mit einem Konto', async () => {
  assert.equal((await call('GET', 'health')).body.ok, true);

  assert.equal((await call('POST', 'register', { email: 'kaputt', password: 'langgenug' })).status, 400);
  assert.equal((await call('POST', 'register', { email: 'a@b.ch', password: 'kurz' })).status, 400);

  const reg = await call('POST', 'register', { email: 'Test@Example.ch', password: 'geheim123', name: 'Test' });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.email, 'test@example.ch');
  assert.equal((await call('POST', 'register', { email: 'test@example.ch', password: 'geheim123' })).status, 409);

  // Passwort steht nicht im Klartext in der Datei
  const raw = fs.readFileSync(path.join(dir, 'users.json'), 'utf8');
  assert.ok(!raw.includes('geheim123'));
  assert.ok(!fs.readFileSync(path.join(dir, 'sessions.json'), 'utf8').includes(reg.body.token));

  assert.equal((await call('POST', 'login', { email: 'test@example.ch', password: 'falsch!!' })).status, 401);
  const login = await call('POST', 'login', { email: 'TEST@example.ch', password: 'geheim123' });
  assert.equal(login.status, 200);
  const t = login.body.token;

  assert.equal((await call('GET', 'data')).status, 401);
  assert.deepEqual((await call('GET', 'data', null, t)).body, { rev: 0, sets: [], settings: {} });

  const set = { id: 'abc123', title: 'Englisch', cards: [{ id: 'c1', term: 'boss', definition: 'Chef' }], updated: 5 };
  assert.equal((await call('PUT', 'data', { rev: 0, sets: [set], settings: { learnSize: 20, evil: 'x' } }, t)).body.rev, 1);
  const got = (await call('GET', 'data', null, t)).body;
  assert.equal(got.sets[0].title, 'Englisch');
  assert.deepEqual(got.settings, { learnSize: 20 });

  // Veralteter Stand → Konflikt mit den aktuellen Daten
  const conflict = await call('PUT', 'data', { rev: 0, sets: [] }, t);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.rev, 1);

  // Fremdes Konto sieht die Sets nicht
  const other = (await call('POST', 'register', { email: 'b@example.ch', password: 'anderes123' })).body.token;
  assert.deepEqual((await call('GET', 'data', null, other)).body.sets, []);

  assert.equal((await call('POST', 'logout', null, t)).status, 200);
  assert.equal((await call('GET', 'me', null, t)).status, 401);
  assert.equal((await call('GET', 'me', null, reg.body.token)).status, 200); // andere Sitzung läuft weiter

  assert.equal((await call('DELETE', 'account', { password: 'falsch!!' }, reg.body.token)).status, 401);
  assert.equal((await call('DELETE', 'account', { password: 'geheim123' }, reg.body.token)).status, 200);
  assert.equal((await call('POST', 'login', { email: 'test@example.ch', password: 'geheim123' })).status, 401);
});

test('liefert die App aus, aber nie den Ordner server/', async () => {
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/js/logic.js`)).status, 200);
  assert.equal((await fetch(`${base}/server/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/server/data/users.json`)).status, 404);
  assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
});
