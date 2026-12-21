/*
 * Free Quiz – Test-Backend (nur zum lokalen Ausprobieren).
 *
 * Startet einen kleinen Server, der die App ausliefert und unter /api
 * Konten, Anmeldung und das Speichern der Sets anbietet.
 * Alles wird als JSON-Dateien im Ordner server/data/ gespeichert.
 *
 *   node server/server.js            → http://localhost:5180
 *   PORT=6000 node server/server.js  → anderer Port
 *
 * Später wird das durch ein richtiges Backend (z. B. PocketBase auf dem
 * eigenen Server) ersetzt. Die App spricht nur mit /api, darum lässt sich
 * das austauschen, ohne die Oberfläche neu zu bauen.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FQ = require('../js/logic.js');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.FQ_DATA_DIR || path.join(__dirname, 'data');
const PORT = Number(process.env.PORT) || 5180;
const SESSION_DAYS = 30;
const MAX_BODY = 5 * 1024 * 1024; // 5 MB
const MIN_PASSWORD = 8;

// ---------- Dateien lesen und schreiben ----------

fs.mkdirSync(path.join(DATA_DIR, 'sets'), { recursive: true });

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// Erst in eine Hilfsdatei schreiben, dann umbenennen: so ist eine Datei nie halb geschrieben
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const userDataFile = (id) => path.join(DATA_DIR, 'sets', `${id}.json`);

const loadUsers = () => readJson(USERS_FILE, []);
const saveUsers = (users) => writeJson(USERS_FILE, users);
const loadSessions = () => readJson(SESSIONS_FILE, {});
const saveSessions = (s) => writeJson(SESSIONS_FILE, s);

// ---------- Passwörter und Sitzungen ----------

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash };
}

function checkPassword(user, password) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}

// Gespeichert wird nur ein Hash des Tokens: wer die Datei sieht, kann sich trotzdem nicht anmelden
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessions = loadSessions();
  const now = Date.now();
  for (const [k, s] of Object.entries(sessions)) if (s.expires < now) delete sessions[k];
  sessions[tokenHash(token)] = { userId, expires: now + SESSION_DAYS * 86400000 };
  saveSessions(sessions);
  return token;
}

function sessionUser(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const s = loadSessions()[tokenHash(m[1])];
  if (!s || s.expires < Date.now()) return null;
  return loadUsers().find((u) => u.id === s.userId) || null;
}

function endSessions(userId, onlyToken) {
  const sessions = loadSessions();
  for (const [k, s] of Object.entries(sessions)) {
    if (onlyToken ? k === tokenHash(onlyToken) : s.userId === userId) delete sessions[k];
  }
  saveSessions(sessions);
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, created: u.created });

// ---------- Schutz gegen Durchprobieren (pro IP) ----------

const attempts = new Map();
function rateLimited(ip, max = 10, windowMs = 15 * 60000) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  attempts.set(ip, list);
  return list.length > max;
}

// ---------- Daten eines Kontos ----------

const SETTING_KEYS = ['direction', 'mcDirection', 'learnSize', 'mcSize'];

function cleanSettings(s) {
  const out = {};
  if (!s || typeof s !== 'object') return out;
  for (const k of SETTING_KEYS) {
    const v = s[k];
    if (typeof v === 'string' && v.length <= 40) out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

const loadUserData = (id) => readJson(userDataFile(id), { rev: 0, sets: [], settings: {} });

// ---------- HTTP ----------

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Zu gross.'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) {
        reject(Object.assign(new Error('Ungültige Anfrage.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

async function api(req, res, route) {
  const ip = req.socket.remoteAddress || '';

  if (route === 'health' && req.method === 'GET') return send(res, 200, { ok: true, test: true });

  if (route === 'register' && req.method === 'POST') {
    if (rateLimited(ip)) return send(res, 429, { error: 'Zu viele Versuche. Bitte warte ein paar Minuten.' });
    const b = await readBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const name = String(b.name || '').trim().slice(0, 40);
    const password = String(b.password || '');
    if (!EMAIL_RE.test(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
    if (password.length < MIN_PASSWORD) return send(res, 400, { error: `Das Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.` });
    if (password.length > 200) return send(res, 400, { error: 'Das Passwort ist zu lang.' });
    const users = loadUsers();
    if (users.some((u) => u.email === email)) return send(res, 409, { error: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.' });
    const user = { id: FQ.uid(), email, name: name || email.split('@')[0], created: Date.now(), ...hashPassword(password) };
    users.push(user);
    saveUsers(users);
    return send(res, 201, { token: createSession(user.id), user: publicUser(user) });
  }

  if (route === 'login' && req.method === 'POST') {
    if (rateLimited(ip)) return send(res, 429, { error: 'Zu viele Versuche. Bitte warte ein paar Minuten.' });
    const b = await readBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const user = loadUsers().find((u) => u.email === email);
    // Gleiche Meldung, egal ob E-Mail oder Passwort falsch ist
    if (!user || !checkPassword(user, String(b.password || ''))) {
      return send(res, 401, { error: 'E-Mail oder Passwort stimmt nicht.' });
    }
    return send(res, 200, { token: createSession(user.id), user: publicUser(user) });
  }

  const user = sessionUser(req);
  if (!user) return send(res, 401, { error: 'Bitte melde dich an.' });

  if (route === 'me' && req.method === 'GET') return send(res, 200, { user: publicUser(user) });

  if (route === 'logout' && req.method === 'POST') {
    endSessions(user.id, req.headers.authorization.slice(7));
    return send(res, 200, { ok: true });
  }

  if (route === 'data' && req.method === 'GET') return send(res, 200, loadUserData(user.id));

  if (route === 'data' && req.method === 'PUT') {
    const b = await readBody(req);
    const current = loadUserData(user.id);
    // Wurde inzwischen von einem anderen Gerät gespeichert? Dann erst zusammenführen.
    if (Number(b.rev) !== current.rev) return send(res, 409, { error: 'Konflikt', ...current });
    let sets;
    try { sets = FQ.sanitizeImport({ sets: Array.isArray(b.sets) ? b.sets : [] }); } catch (e) {
      return send(res, 400, { error: 'Ungültige Daten.' });
    }
    const next = { rev: current.rev + 1, sets, settings: cleanSettings(b.settings), saved: Date.now() };
    writeJson(userDataFile(user.id), next);
    return send(res, 200, { rev: next.rev });
  }

  if (route === 'account' && req.method === 'DELETE') {
    if (rateLimited(ip)) return send(res, 429, { error: 'Zu viele Versuche. Bitte warte ein paar Minuten.' });
    const b = await readBody(req);
    if (!checkPassword(user, String(b.password || ''))) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
    saveUsers(loadUsers().filter((u) => u.id !== user.id));
    endSessions(user.id);
    fs.rmSync(userDataFile(user.id), { force: true });
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Nicht gefunden.' });
}

// ---------- App-Dateien ausliefern (nie den Ordner server/) ----------

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const PUBLIC = new Set(['index.html', 'css', 'js']);

function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
  const file = path.normalize(path.join(ROOT, rel));
  const top = path.relative(ROOT, file).split(path.sep)[0];
  if (!file.startsWith(ROOT + path.sep) || !PUBLIC.has(top)) {
    res.writeHead(404, SECURITY_HEADERS);
    return res.end('Nicht gefunden');
  }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, SECURITY_HEADERS); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const m = /^\/api\/([a-z]+)$/.exec(url.pathname);
  try {
    if (m) await api(req, res, m[1]);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url.pathname);
    else send(res, 405, { error: 'Nicht erlaubt.' });
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Serverfehler.' });
    if (!e.status) console.error(e);
  }
});

if (require.main === module) {
  // Nur auf diesem Computer erreichbar, nicht im Netzwerk
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Free Quiz Test-Backend läuft: http://localhost:${PORT}`);
    console.log(`Daten liegen in ${DATA_DIR}`);
  });
}

module.exports = { server };
