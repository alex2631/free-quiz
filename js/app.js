/*
 * Free Quiz – Oberfläche
 * Seiten (über die Adresse nach dem #):
 *   #/            Startseite mit allen Sets
 *   #/new         Neues Set
 *   #/set/ID      Übersicht eines Sets
 *   #/edit/ID     Set bearbeiten
 *   #/cards/ID    Karteikarten
 *   #/learn/ID    Lernmodus
 *   #/choice/ID   Multiple Choice
 *   #/datenschutz Datenschutzerklärung
 *   #/anleitung   Set von Quizlet übernehmen, mit Bildern (img/anleitung)
 *   #/s/<Link>    geteiltes Set ansehen und übernehmen (nur angemeldet)
 *   #/statistik   Besucherzahlen (nur für berechtigte Konten), #/statistik/<Konto-ID oder gast-Nummer> Profil
 */
(function () {
  'use strict';

  const FQ = window.FQ;
  const app = document.getElementById('app');
  let data = Store.load();
  // Ältere gespeicherte Daten auf das aktuelle Format bringen
  // und die alten Karteikarten-Stapel in den gemeinsamen Fortschritt übernehmen
  let migrated = false;
  data.sets.forEach((set) => set.cards.forEach((c) => {
    c.progress = FQ.mergeFlash(c.progress, c.flash);
    if ('flash' in c) { delete c.flash; migrated = true; }
  }));
  let cleanup = []; // wird beim Seitenwechsel aufgeräumt (Tasten, Timer)
  let apiAvailable = false; // läuft ein Backend unter /api? (siehe „Konto“)
  let account = null;       // angemeldetes Konto oder null

  // Fokus-Rahmen nur zeigen, wenn jemand mit der Tab-Taste navigiert (siehe style.css)
  const root = document.documentElement;
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab') root.classList.add('kbd'); }, true);
  document.addEventListener('pointerdown', () => root.classList.remove('kbd'), true);

  const themeBtn = document.getElementById('themeBtn');

  // ---------- Hilfsfunktionen ----------

  const $ = (sel) => app.querySelector(sel);
  const save = () => { const ok = Store.save(data); syncSoon(); return ok; };
  if (migrated) save();
  const findSet = (id) => data.sets.find((s) => s.id === id);
  const touch = (set) => { set.updated = Date.now(); save(); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function onKey(handler) {
    document.addEventListener('keydown', handler);
    cleanup.push(() => document.removeEventListener('keydown', handler));
  }

  function toast(message, isError = false) {
    document.querySelectorAll('.toast').forEach((old) => old.remove());
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error' : '');
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('hide'), 2800);
    setTimeout(() => el.remove(), 3300);
  }

  function progressBar(st, extraClass = '') {
    if (!st.total) return '';
    const pct = (n) => ((n / st.total) * 100).toFixed(1) + '%';
    return `<div class="bar ${extraClass}" title="${st.known} gekonnt, ${st.learning} am Lernen, ${st.new} neu">
      <span class="known" style="width:${pct(st.known)}"></span><span class="learning" style="width:${pct(st.learning)}"></span>
    </div>`;
  }

  // Fortschritt einer Karte als kleines Etikett (gleich für alle Modi)
  function learnState(card) {
    const st = FQ.cardState(card);
    if (st === 'new') return '<span class="pill new" title="Noch nicht geübt">neu</span>';
    if (st === 'known') return '<span class="pill known" title="Gekonnt">gekonnt</span>';
    return '<span class="pill learning" title="Am Lernen">üben</span>';
  }

  const DEMO_PAIRS = [
    ['das Haus', 'the house'], ['der Hund', 'the dog'], ['die Katze', 'the cat'],
    ['der Baum', 'the tree'], ['das Buch', 'the book'], ['die Schule', 'the school'],
    ['lernen', 'to learn'], ['schnell', 'fast / quick'], ['der Apfel', 'the apple'],
    ['das Wasser', 'the water'], ['der Freund', 'the friend'], ['die Stadt', 'the city / the town'],
    ['das Fenster', 'the window'], ['die Tür', 'the door'], ['der Tisch', 'the table'],
    ['der Stuhl', 'the chair'], ['die Woche', 'the week'], ['das Jahr', 'the year'],
    ['heute', 'today'], ['morgen', 'tomorrow'], ['gestern', 'yesterday'],
    ['groß', 'big / tall'], ['klein', 'small / little'], ['glücklich', 'happy'],
    ['müde', 'tired'], ['schwierig', 'difficult'], ['einfach', 'easy / simple'],
    ['vergessen', 'to forget'], ['verstehen', 'to understand'], ['die Antwort', 'the answer'],
  ];

  function newSet(title, cards) {
    const now = Date.now();
    return {
      id: FQ.uid(),
      title,
      cards: cards.map((c) => ({ id: FQ.uid(), term: c.term, definition: c.definition, progress: null })),
      created: now,
      updated: now,
    };
  }

  // ---------- Animationen und Dialoge ----------

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Eigenes Bestätigungsfenster statt des grauen Browser-Popups.
  // Gibt ein Promise zurück: true = bestätigt, false = abgebrochen.
  function confirmDialog({ title, text, confirmLabel = 'OK', danger = false }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'modal-backdrop';
      back.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          ${danger ? '<div class="modal-icon" aria-hidden="true">🗑</div>' : ''}
          <h2 id="modalTitle">${esc(title)}</h2>
          <p class="muted">${esc(text)}</p>
          <div class="row-actions">
            <span class="spacer"></span>
            <button class="btn" type="button" data-answer="no">Abbrechen</button>
            <button class="btn ${danger ? 'danger-solid' : 'primary'}" type="button" data-answer="yes">${esc(confirmLabel)}</button>
          </div>
        </div>`;
      const previousFocus = document.activeElement;
      const close = (answer) => {
        document.removeEventListener('keydown', onKey, true);
        back.classList.add('closing');
        setTimeout(() => back.remove(), reducedMotion() ? 0 : 180);
        if (previousFocus && previousFocus.focus) previousFocus.focus();
        resolve(answer);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(true); }
      };
      back.addEventListener('click', (e) => {
        if (e.target === back) return close(false);
        const btn = e.target.closest('[data-answer]');
        if (btn) close(btn.dataset.answer === 'yes');
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(back);
      back.querySelector('[data-answer="no"]').focus();
    });
  }

  // Konfetti zum Feiern (ohne Bibliothek, reine CSS-Animation)
  function confetti(amount = 90) {
    if (reducedMotion()) return;
    const colors = ['#4255ff', '#51cfff', '#ffcd1f', '#59e8b5', '#ff8a8a', '#a8b1ff'];
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < amount; i++) {
      const p = document.createElement('i');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--drift', `${(Math.random() - 0.5) * 220}px`);
      p.style.setProperty('--spin', `${(Math.random() - 0.5) * 1440}deg`);
      p.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
      p.style.animationDelay = `${Math.random() * 0.35}s`;
      if (i % 3 === 0) p.style.borderRadius = '50%';
      layer.appendChild(p);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 3600);
  }

  // Kurzes "Hüpfen", z. B. wenn ein Zähler steigt
  function bump(el) {
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  async function deleteSet(set, tileEl) {
    const ok = await confirmDialog({
      title: `„${set.title}“ löschen?`,
      text: `${set.cards.length === 1 ? 'Die Karte' : `Alle ${set.cards.length} Karten`} und der Lernfortschritt gehen verloren. Das kann nicht rückgängig gemacht werden.${account ? ' Hast du das Set per Link geteilt, funktioniert der Link danach nicht mehr.' : ''}`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return false;
    data.sets = data.sets.filter((s) => s !== set);
    save();
    if (account && sb) sb.rpc('stop_share', { set_id: set.id }).then(() => {}, () => {}); // Link zum gelöschten Set beenden
    if (tileEl && !reducedMotion()) {
      tileEl.classList.add('removing');
      await new Promise((r) => setTimeout(r, 320));
    }
    toast(`„${set.title}“ gelöscht.`);
    return true;
  }

  // ---------- Router ----------

  function route() {
    cleanup.forEach((fn) => fn());
    cleanup = [];
    const [, view, id] = location.hash.slice(1).split('/');
    // Link aus „Passwort vergessen“: Schlüssel aus der Adresse nehmen, Startseite zeigen, Fenster öffnen
    if (view === 'passwort') {
      history.replaceState(null, '', '#/');
      route();
      if (id) openNewPasswordDialog(id);
      return;
    }
    const set = id ? findSet(id) : null;

    if (account && account.blocked && !['datenschutz', 'mitteilungen'].includes(view)) renderBlocked();
    else if (view === 'new') renderEditor(null);
    else if (['set', 'edit', 'cards', 'learn', 'choice'].includes(view) && !set) location.hash = '#/';
    else if (view === 'set') renderSet(set);
    else if (view === 'edit') renderEditor(set);
    else if (view === 'cards') renderFlashcards(set);
    else if (view === 'learn') renderLearn(set);
    else if (view === 'choice') renderChoice(set);
    else if (view === 's') renderShared(id || '');
    else if (view === 'datenschutz') renderPrivacy();
    else if (view === 'anleitung') renderGuide();
    else if (view === 'statistik') renderStats(id);
    else if (view === 'mitteilungen') renderInbox(id);
    else renderHome();
    updateGate();
    trackView();
    window.scrollTo(0, 0);
    // Neue Seite sanft einblenden
    app.classList.remove('page-enter');
    void app.offsetWidth;
    app.classList.add('page-enter');
  }

  // ---------- PDF lesen (PDF.js wird erst geladen, wenn man es braucht) ----------

  const PDF = (() => {
    const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs';
    const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
    let loading = null;

    function pdfjs() {
      if (!loading) {
        loading = import(PDFJS_URL).then((lib) => {
          lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
          return lib;
        }).catch((e) => { loading = null; throw e; });
      }
      return loading;
    }

    // Liefert pro Seite die Textstücke mit Position (für die Spaltenerkennung)
    async function readPages(file, job, setStatus) {
      setStatus('PDF wird geöffnet…', 0);
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      const count = Math.min(doc.numPages, 30);
      for (let n = 1; n <= count; n++) {
        if (job.cancelled) break;
        setStatus(`Seite ${n} von ${count} wird gelesen…`, (n - 1) / count);
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const words = [];
        for (const item of content.items) {
          if (!item.str || !item.str.trim()) continue;
          const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          const h = Math.abs(item.height || item.transform[3]) || 10;
          // Längere Textstücke in Wörter aufteilen, damit Spalten erkannt werden
          const parts = item.str.split(/(\s{2,}|\t)/).filter((t) => t.trim());
          const charW = item.width / Math.max(1, item.str.length);
          let offset = 0;
          for (const part of parts) {
            const idx = item.str.indexOf(part, offset);
            offset = idx + part.length;
            words.push({ text: part, x0: x + idx * charW, x1: x + (idx + part.length) * charW, y0: y - h, y1: y });
          }
        }
        pages.push(words);
      }
      if (doc.numPages > count) toast(`Nur die ersten ${count} Seiten werden gelesen.`);
      return pages;
    }

    return { readPages };
  })();

  // ---------- Startauswahl (Karteikarten, Lernen, Multiple Choice) ----------

  function piles(learning, known) {
    return `<div class="pile-stats">
      <div class="pile learning"><span class="num">${learning}</span>Noch lernen</div>
      <div class="pile known"><span class="num">${known}</span>Kann ich</div>
    </div>`;
  }

  // Wie bei den Karteikarten: Stapel anzeigen, dann alle oder nur die noch
  // nicht gekonnten Karten üben. sizeKey: gespeicherte Rundengrösse (0 = alle).
  function practiceStart(stage, set, { title, intro, sizeKey, sizeLabel, onStart }) {
    const all = set.cards.map((c) => c.id);
    const todo = set.cards.filter((c) => !FQ.isKnown(c)).map((c) => c.id);
    const known = all.length - todo.length;
    const sizes = [10, 20].filter((x) => x < all.length);
    let size = Number(data.settings[sizeKey] ?? 10);
    if (size && !sizes.includes(size)) size = 0;

    stage.className = 'stage q-enter';
    stage.innerHTML = `
      <div class="mc-start">
        <h2>${title}</h2>
        ${piles(todo.length, known)}
        <p class="muted">${todo.length
          ? (known ? 'Übe die Karten, die du noch nicht kannst, oder geh alle nochmal durch.' : intro)
          : 'Du kannst schon alle Karten. Willst du sie nochmal durchgehen?'}</p>
        ${sizes.length ? `
          <p class="mc-size-label">${sizeLabel}</p>
          <div class="seg" role="group" aria-label="${sizeLabel}">
            ${sizes.map((x) => `<button type="button" data-size="${x}">${x}</button>`).join('')}
            <button type="button" data-size="0">Alle</button>
          </div>` : ''}
        <div class="row-actions center start-actions">
          <button class="btn ${todo.length ? '' : 'primary'}" id="allBtn" type="button">Alle ${plural(all.length, 'Karte', 'Karten')}</button>
          ${todo.length ? `<button class="btn primary" id="todoBtn" type="button">Noch zu lernende üben (${todo.length})</button>` : ''}
        </div>
      </div>`;

    const markSize = () => stage.querySelectorAll('.seg button').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.size) === size);
    });
    stage.querySelectorAll('.seg button').forEach((b) => {
      b.onclick = () => {
        size = Number(b.dataset.size);
        data.settings[sizeKey] = size;
        save();
        markSize();
      };
    });
    markSize();
    stage.querySelector('#allBtn').onclick = () => onStart('all', all, size);
    const todoBtn = stage.querySelector('#todoBtn');
    if (todoBtn) todoBtn.onclick = () => onStart('todo', todo, size);
  }

  // ---------- Startseite ----------

  let homeSubject = null; // gewähltes Fach, null = alle, '' = ohne Fach
  const inSubject = (set, name) => FQ.cleanSubject(set.subject).toLowerCase() === name.toLowerCase();

  // Fächer stehen in den Einstellungen (auch leere) und bei den Sets
  const allSubjects = () => FQ.subjectList(data.sets, data.settings.subjects);

  const colorOf = (name) => FQ.subjectColor(name, data.settings.subjectColors);
  const colorHex = (n) => FQ.SUBJECT_COLORS[n][1];
  // Fach eines Sets als farbiges Feld, leer wenn es keines hat
  const subjectTag = (set) => (FQ.cleanSubject(set.subject)
    ? `<span class="subject-tag" style="--c:${colorHex(colorOf(set.subject))}">${esc(set.subject)}</span> ` : '');

  // Neues Fach anlegen oder (mit name) umbenennen, Sets zuordnen und löschen
  function openSubjectDialog(name) {
    const sets = [...data.sets].sort((a, b) => b.updated - a.updated);
    let color = name ? colorOf(name) : FQ.randomColor(allSubjects().map(colorOf));
    const { form, close } = formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="subjectTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <h2 id="subjectTitle">${name ? 'Fach bearbeiten' : 'Neues Fach'}</h2>
        <div class="subject-name">
          <label class="field"><span>Name</span>
            <input name="subject" type="text" maxlength="40" autocomplete="off" placeholder="z. B. Englisch" value="${esc(name)}"></label>
          <button class="color-btn" type="button" title="Farbe ändern" aria-expanded="false" aria-controls="subjectPalette"></button>
        </div>
        <div class="palette" id="subjectPalette" role="group" aria-label="Farbe" hidden>
          ${FQ.SUBJECT_COLORS.map(([label, hex], i) => `<button type="button" data-color="${i}" style="--c:${hex}" title="${label}" aria-label="${label}"></button>`).join('')}
        </div>
        ${sets.length ? `<fieldset class="pick-sets"><legend>Welche Sets gehören dazu?</legend>
          ${sets.map((s, i) => `<label><input type="checkbox" value="${i}" ${name && inSubject(s, name) ? 'checked' : ''}>
            <span>${esc(s.title)}${FQ.cleanSubject(s.subject) && !(name && inSubject(s, name)) ? ` <small class="muted">jetzt in ${esc(s.subject)}</small>` : ''}</span></label>`).join('')}
        </fieldset>` : ''}
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          ${name ? '<button class="btn danger" type="button" data-remove>Fach löschen</button>' : ''}
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn primary" type="submit">${name ? 'Speichern' : 'Fach anlegen'}</button>
        </div>
      </form>`, async (f, done) => {
      const next = FQ.cleanSubject(f.subject.value);
      if (!next) throw new Error('Bitte einen Namen eingeben.');
      const others = allSubjects().filter((s) => s !== name);
      if (others.some((s) => s.toLowerCase() === next.toLowerCase())) throw Object.assign(new Error(`Das Fach „${next}“ gibt es schon.`), { plain: true });
      if (!name && others.length >= 50) throw new Error('Mehr als 50 Fächer gehen nicht.');
      const picked = new Set([...f.querySelectorAll('.pick-sets input:checked')].map((el) => sets[Number(el.value)]));
      changeSubjects([...others, next], { [next.toLowerCase()]: color }, (s) => (picked.has(s) ? next : name && inSubject(s, name) ? '' : null));
      homeSubject = next;
      done();
      renderHome();
      toast(name ? 'Gespeichert.' : `Fach „${next}“ angelegt.`);
    });
    const colorBtn = form.querySelector('.color-btn');
    const palette = form.querySelector('.palette');
    const showPalette = (open) => { palette.hidden = !open; colorBtn.setAttribute('aria-expanded', open); };
    const drawColor = () => {
      colorBtn.style.setProperty('--c', colorHex(color));
      colorBtn.setAttribute('aria-label', `Farbe ändern, jetzt ${FQ.SUBJECT_COLORS[color][0]}`);
      palette.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === color));
    };
    drawColor();
    colorBtn.onclick = () => {
      showPalette(palette.hidden);
      if (!palette.hidden) palette.children[color].focus();
    };
    palette.onclick = (e) => {
      const b = e.target.closest('[data-color]');
      if (!b) return;
      color = Number(b.dataset.color);
      drawColor();
      showPalette(false);
      colorBtn.focus();
    };
    const remove = form.querySelector('[data-remove]');
    if (remove) remove.onclick = async () => {
      close();
      if (!await confirmDialog({ title: `Fach „${name}“ löschen?`, text: 'Die Sets bleiben erhalten, sie haben danach kein Fach mehr.', confirmLabel: 'Löschen', danger: true })) return;
      changeSubjects(allSubjects().filter((s) => s !== name), {}, (s) => (inSubject(s, name) ? '' : null));
      homeSubject = null;
      renderHome();
      toast(`Fach „${name}“ gelöscht.`);
    };
    form.subject.focus();
  }

  // colors: neue Farben (Fach klein geschrieben → Nummer)
  // pick(set) gibt das neue Fach zurück, '' = keines, null = unverändert
  function changeSubjects(list, colors, pick) {
    // Farben aller Fächer festhalten und die von gelöschten oder umbenannten weglassen
    const kept = Object.fromEntries(list.map((s) => [s.toLowerCase(), colorOf(s)]));
    // „updated“ muss steigen, damit die Änderung beim Abgleich gewinnt; die Reihenfolge der Sets bleibt
    const now = Date.now();
    [...data.sets].sort((a, b) => a.updated - b.updated).forEach((s, i) => {
      const to = pick(s);
      if (to === null || to === (s.subject || '')) return;
      if (to) s.subject = to; else delete s.subject;
      s.updated = now + i;
    });
    data.settings.subjects = list;
    data.settings.subjectColors = { ...kept, ...colors };
    save();
  }

  function renderHome() {
    const all = [...data.sets].sort((a, b) => b.updated - a.updated);
    const subjects = allSubjects();
    const without = all.some((s) => inSubject(s, ''));
    // Das gewählte Fach kann inzwischen weg sein, z. B. auf einem anderen Gerät gelöscht
    if (!subjects.length || (homeSubject === '' && !without) || (homeSubject && !subjects.includes(homeSubject))) homeSubject = null;
    const sets = homeSubject === null ? all : all.filter((s) => inSubject(s, homeSubject));
    const choices = subjects.length ? [[null, 'Alle'], ...subjects.map((s) => [s, s]), ...(without ? [['', 'Ohne Fach']] : [])] : [];
    document.title = 'Free Quiz';
    app.innerHTML = `
      <div class="page-head">
        <h1>Deine Lernsets</h1>
        ${all.length ? '<a class="btn primary" href="#/new">+ Neues Set</a>' : ''}
      </div>
      ${all.length || subjects.length ? `<div class="chips" role="group" aria-label="Fach">
        ${choices.map(([key, label], i) => `<button type="button" data-choice="${i}" aria-pressed="${key === homeSubject}" ${key ? `class="has-color" style="--c:${colorHex(colorOf(key))}"` : ''}>${esc(label)}</button>`).join('')}
        <button type="button" class="chip-new" id="newSubject">+ Neues Fach</button>
      </div>` : ''}
      ${homeSubject && sets.length ? '<p class="subject-tools"><button class="link-btn" type="button" id="editSubject">Fach bearbeiten</button></p>' : ''}
      ${!sets.length && all.length ? `<div class="empty">
          <p class="big">Noch keine Sets in diesem Fach</p>
          <div class="row-actions center">
            <a class="btn primary" href="#/new">+ Neues Set</a>
            <button class="btn" type="button" id="editSubject">Fach bearbeiten</button>
          </div>
        </div>` : sets.length ? `<div class="grid">${sets.map((s, i) => setTile(s, i)).join('')}</div>` : `
        <div class="empty">
          <div class="empty-art" aria-hidden="true"><span></span><span></span></div>
          <p class="big">Noch keine Lernsets</p>
          <p class="muted">Leg dein erstes Set an, zum Beispiel die Vokabeln für den nächsten Test.</p>
          <div class="row-actions center">
            <a class="btn primary" href="#/new">+ Erstes Set anlegen</a>
            <button class="btn demo-btn" type="button">Beispiel-Set ausprobieren (${DEMO_PAIRS.length} Vokabeln)</button>
          </div>
        </div>`}
      <section class="backup">
        <h2>Sicherung und geteilte Sets</h2>
        <p class="muted">${account
          ? 'Deine Sets werden in deinem Konto gespeichert und sind auf allen Geräten da, auf denen du angemeldet bist. Eine Sicherung als Datei kannst du trotzdem herunterladen.'
          : `Deine Sets werden nur in diesem Browser gespeichert. Lade ab und zu eine Sicherung herunter.
          Damit kannst du sie auch auf ein anderes Gerät übertragen.${apiAvailable ? ' Oder melde dich an, dann sind sie überall da.' : ''}`}</p>
        <p class="muted">Hat dir jemand ein Set geschickt? Lade die Datei mit „Datei laden“.
          Ein Set verschickst du auf seiner Seite mit „Teilen“, per Link oder als Datei.</p>
        <div class="row-actions">
          <button class="btn" id="exportBtn" type="button" ${all.length ? '' : 'disabled'}>Sicherung herunterladen</button>
          <label class="btn">Datei laden<input type="file" id="importFile" accept=".json,application/json" hidden></label>
        </div>
      </section>`;

    const wire = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    wire('#newSubject', () => openSubjectDialog(''));
    wire('#editSubject', () => openSubjectDialog(homeSubject));
    app.querySelectorAll('[data-choice]').forEach((btn) => {
      btn.onclick = () => {
        [homeSubject] = choices[Number(btn.dataset.choice)];
        renderHome();
        app.querySelector(`[data-choice="${btn.dataset.choice}"]`).focus();
      };
    });
    app.querySelectorAll('.demo-btn').forEach((btn) => {
      btn.onclick = () => {
        const set = newSet('Beispiel: Englisch-Vokabeln', DEMO_PAIRS.map(([term, definition]) => ({ term, definition })));
        homeSubject = null;
        data.sets.push(set);
        save();
        location.hash = `#/set/${set.id}`;
      };
    });
    app.querySelectorAll('.tile-del').forEach((btn) => {
      btn.onclick = async () => {
        const wrap = btn.closest('.tile-wrap');
        const set = findSet(wrap.dataset.set);
        if (set && await deleteSet(set, wrap)) renderHome();
      };
    });
    $('#exportBtn').onclick = exportData;
    $('#importFile').onchange = (e) => {
      if (e.target.files[0]) importFile(e.target.files[0]);
      e.target.value = '';
    };
  }

  function setTile(set, i) {
    const st = FQ.setStats(set.cards);
    return `<div class="tile-wrap" style="--i:${i}" data-set="${esc(set.id)}">
      <a class="tile" href="#/set/${esc(set.id)}">
        <h3>${esc(set.title)}</h3>
        <p class="muted">${subjectTag(set)}${plural(st.total, 'Karte', 'Karten')}${st.total - st.known ? ` · <strong class="due">${st.total - st.known} zu lernen</strong>` : ' · alles gelernt ✓'}</p>
        ${progressBar(st)}
      </a>
      <button class="tile-del" type="button" title="Set löschen" aria-label="${esc(set.title)} löschen">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 9zm4 2v8h2v-8h-2zm4 0v8h2v-8h-2z"/></svg>
      </button>
    </div>`;
  }

  function downloadJson(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Fenster „Teilen“: per Link (nur mit Konto) oder als Datei
  function openShareDialog(set) {
    const mine = FQ.shareSetData(set).sets[0];
    let link = '';      // Kennung des Links, leer = noch nicht geteilt
    let stale = false;  // geteilte Kopie ist älter als das Set
    const url = () => `${appUrl()}#/s/${link}`;
    const { back, form, close } = formModal(`
      <form class="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="shareTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <h2 id="shareTitle">Set teilen</h2>
        <div class="share-body"><p class="muted">Wird geladen …</p></div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit" hidden></button>
        <div class="share-more"></div>
        <button class="link-btn" type="button" data-file>Stattdessen als Datei verschicken</button>
      </form>`, async () => {
      if (!account) { close(); return openAuthDialog('login'); }
      if (!link || stale) {
        const isNew = !link;
        const { data: id, error } = await sb.rpc('share_set', { set_id: set.id, title: mine.title, cards: mine.cards });
        if (error) throw shareError(error);
        link = id;
        stale = false;
        draw();
        return toast(isNew ? 'Link erstellt.' : 'Link aktualisiert.');
      }
      try {
        await navigator.clipboard.writeText(url());
        toast('Link kopiert.');
      } catch (e) {
        form.querySelector('.share-link').select();
        throw new Error('Kopieren hat nicht geklappt. Der Link ist markiert, kopiere ihn von Hand.');
      }
    });
    const body = form.querySelector('.share-body');
    const main = form.querySelector('[type="submit"]');
    const more = form.querySelector('.share-more');
    form.querySelector('[data-file]').onclick = () => { close(); shareFile(set); };

    function draw() {
      main.hidden = false;
      more.innerHTML = '';
      if (!account) {
        body.innerHTML = '<p class="muted">Mit einem Link kann deine Klasse das Set direkt öffnen. Dafür brauchst du ein Konto, und wer den Link öffnet auch.</p>';
        main.textContent = 'Anmelden oder registrieren';
        return;
      }
      if (!link) {
        body.innerHTML = `<p class="muted">Wer den Link hat und angemeldet ist, sieht Titel und Karten und kann das Set übernehmen.
          Dein Fortschritt und dein Name werden nicht geteilt.</p>`;
        main.textContent = 'Link erstellen';
        return;
      }
      body.innerHTML = `<input class="share-link" readonly aria-label="Link zum Set" value="${esc(url())}">
        <p class="muted small">${stale ? 'Du hast das Set seit dem Teilen geändert. Der Link zeigt noch die alte Fassung.' : 'Wer den Link öffnet, muss angemeldet sein.'}</p>`;
      body.querySelector('.share-link').onfocus = (e) => e.target.select();
      main.textContent = stale ? 'Link aktualisieren' : 'Link kopieren';
      more.innerHTML = `${navigator.share && !stale ? '<button class="btn" type="button" data-send>Senden …</button>' : ''}
        <button class="btn danger" type="button" data-stop>Teilen beenden</button>`;
      const send = more.querySelector('[data-send]');
      if (send) send.onclick = () => navigator.share({ title: set.title, text: `Lernset „${set.title}“ für Free Quiz`, url: url() }).catch(() => {});
      more.querySelector('[data-stop]').onclick = async (e) => {
        e.target.disabled = true;
        const { error } = await sb.rpc('stop_share', { set_id: set.id });
        if (error) { e.target.disabled = false; return toast('Das hat nicht geklappt. Prüfe deine Verbindung.', true); }
        link = '';
        stale = false;
        draw();
        toast('Der Link funktioniert nicht mehr.');
      };
    }

    if (!account) return draw();
    (async () => {
      try {
        if (!sb) throw new Error('offline');
        const { data: have, error } = await sb.rpc('my_share', { set_id: set.id });
        if (error) throw error;
        if (have) { link = have.id; stale = !FQ.sameContent(have, mine); }
        if (back.isConnected) draw();
      } catch (e) {
        body.innerHTML = '<p class="muted">Keine Verbindung zum Server. Als Datei kannst du das Set trotzdem verschicken.</p>';
      }
    })();
  }

  function shareError(error) {
    const m = String(error.message || '');
    if (isBlocked(error)) return new Error('Dein Konto ist gesperrt.');
    if (m.includes('share_too_big')) return new Error('Dieses Set ist zu gross für einen Link. Verschick es als Datei.');
    if (m.includes('share_limit')) return new Error('Du hast schon 100 Sets geteilt. Beende zuerst das Teilen bei einem anderen Set.');
    return error;
  }

  const REPORT_REASONS = ['Beleidigend oder verletzend', 'Persönliche Angaben über jemanden', 'Fremdes Material ohne Erlaubnis', 'Werbung oder Spam', 'Etwas anderes'];

  function openReportDialog(link, title) {
    formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="reportTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <h2 id="reportTitle">„${esc(title)}“ melden</h2>
        <p class="muted">Der Betreiber von Free Quiz schaut sich das Set an. Wer es geteilt hat, erfährt nicht, dass du es gemeldet hast.</p>
        <label class="field"><span>Was stimmt nicht?</span>
          <select name="reason"><option value="">Bitte wählen</option>${REPORT_REASONS.map((r) => `<option>${r}</option>`).join('')}</select></label>
        <label class="field"><span>Genauer <small class="muted">(freiwillig)</small></span><textarea name="more" rows="3" maxlength="800"></textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn primary" type="submit">Melden</button>
        </div>
      </form>`, async (f, close) => {
      const reason = f.reason.value;
      const more = f.more.value.trim();
      if (!reason) throw new Error('Bitte wähle aus, was nicht stimmt.');
      if (reason === REPORT_REASONS[REPORT_REASONS.length - 1] && !more) throw new Error('Bitte schreib kurz, was nicht stimmt.');
      const { error } = await sb.rpc('report_share', { link, message: `Grund: ${reason}${more ? `\n\n${more}` : ''}` });
      if (error) throw ticketError(error);
      close();
      toast('Danke, das Set ist gemeldet. Die Antwort kommt unter „Mitteilungen“.');
    }).form.reason.focus();
  }

  // Seite hinter einem geteilten Link
  const SHARE_KEY = 'free-quiz:open-share'; // geöffneter Link, bis man angemeldet ist
  let backendFailed = false;
  async function renderShared(link) {
    document.title = 'Geteiltes Set · Free Quiz';
    const page = (html) => { app.innerHTML = `<a class="back" href="#/">‹ Alle Sets</a>${html}`; };
    if (!account) {
      if (link) writeStore(SHARE_KEY, JSON.stringify({ link, at: Date.now() }));
      page(`<div class="shared-login">
        <h1>Jemand hat ein Lernset mit dir geteilt</h1>
        <p class="muted">Melde dich an, um es zu öffnen. Noch kein Konto? Die Registrierung ist kostenlos.</p>
        <div class="row-actions"><button class="btn primary" type="button" data-auth="login">Anmelden</button>
          <button class="btn" type="button" data-auth="register">Registrieren</button></div></div>`);
      app.querySelectorAll('[data-auth]').forEach((b) => { b.onclick = () => openAuthDialog(b.dataset.auth); });
      return;
    }
    const failed = () => {
      page('<h1>Geteiltes Set</h1><p class="muted">Das Set konnte nicht geladen werden. Prüfe deine Verbindung.</p><button class="btn" type="button" id="retryShare">Nochmal versuchen</button>');
      $('#retryShare').onclick = () => (sb ? renderShared(link) : location.reload());
    };
    if (backendFailed) return failed();
    page('<h1>Geteiltes Set</h1><p class="muted" id="sharedLoading">Wird geladen …</p>');
    if (!statsReady) return; // Anmeldung wird noch geprüft, danach wird neu gezeichnet
    const waiting = $('#sharedLoading');
    let shared;
    try {
      const { data: found, error } = await sb.rpc('open_share', { link });
      if (error) throw error;
      shared = found;
    } catch (e) {
      if (waiting.isConnected) failed();
      return;
    }
    if (!waiting.isConnected) return; // inzwischen weitergeklickt
    try { localStorage.removeItem(SHARE_KEY); } catch (e) { /* egal */ }
    if (!shared) return page('<h1>Diesen Link gibt es nicht mehr</h1><p class="muted">Das Teilen wurde beendet, oder der Link ist unvollständig. Frag die Person, die ihn dir geschickt hat.</p>');

    const [copy] = FQ.sanitizeImport({ sets: [{ title: shared.title, cards: shared.cards }] });
    const have = shared.own ? findSet(shared.own) : data.sets.find((s) => s.from === link);
    document.title = `${copy.title} · Free Quiz`;
    page(`<section class="set-hero">
        <h1 class="set-title">${esc(copy.title)}</h1>
        <p class="set-meta">${plural(copy.cards.length, 'Begriff', 'Begriffe')} · geteiltes Set</p>
        ${have ? `<p class="muted">${shared.own ? 'Das ist dein eigenes Set. So sehen es andere.' : 'Du hast dieses Set schon übernommen.'}</p>` : ''}
        <div class="row-actions">
          ${have ? `<a class="btn primary" href="#/set/${esc(have.id)}">Mein Set öffnen</a>` : ''}
          ${shared.own ? '' : `<button class="btn ${have ? '' : 'primary'}" type="button" id="takeShare">${have ? 'Nochmal hinzufügen' : 'Zu meinen Sets hinzufügen'}</button>`}
        </div>
      </section>
      <ul class="card-list set-cards">${copy.cards.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`).join('')}</ul>
      ${shared.own || statsAdmin ? '' : '<p class="report"><button class="link-btn" type="button" id="reportShare">Set melden</button></p>'}`);
    const report = $('#reportShare');
    if (report) report.onclick = () => openReportDialog(link, copy.title);
    const take = $('#takeShare');
    if (take) take.onclick = () => {
      const set = { ...newSet(copy.title, copy.cards), from: link };
      homeSubject = null;
      data.sets.push(set);
      save();
      location.hash = `#/set/${set.id}`;
      toast(`„${set.title}“ ist jetzt bei deinen Sets.`);
    };
  }

  // Nach dem Anmelden zum Link zurück, den man davor geöffnet hatte (z. B. nach der Bestätigung per E-Mail)
  function resumeShare() {
    let saved = null;
    try { saved = JSON.parse(readStore(SHARE_KEY)); localStorage.removeItem(SHARE_KEY); } catch (e) { /* egal */ }
    const view = location.hash.slice(1).split('/')[1] || '';
    if (saved && typeof saved.link === 'string' && Date.now() - saved.at < 864e5 && view === '') location.hash = `#/s/${encodeURIComponent(saved.link)}`;
  }

  // Ein Set ohne Lernfortschritt als Datei verschicken. Am Handy über das Teilen-Menü,
  // sonst zum Herunterladen.
  async function shareFile(set) {
    const payload = FQ.shareSetData(set);
    const filename = `${FQ.fileSlug(set.title)}.free-quiz.json`;
    const text = JSON.stringify(payload, null, 2);
    try {
      const file = new File([text], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: set.title, text: `Lernset „${set.title}“ für Free Quiz` });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // Teilen abgebrochen
    }
    downloadJson(payload, filename);
    toast('Set heruntergeladen, ohne deinen Fortschritt. Schick die Datei weiter.');
  }

  function exportData() {
    const payload = { app: 'free-quiz', version: 1, exported: new Date().toISOString(), sets: data.sets };
    downloadJson(payload, `free-quiz-sicherung-${new Date().toISOString().slice(0, 10)}.json`);
  }

  async function importFile(file) {
    try {
      const json = JSON.parse(await file.text());
      const sets = FQ.sanitizeImport(json, data.sets.map((s) => s.id));
      homeSubject = null;
      if (!sets.length) throw new Error('Die Datei enthält keine Sets.');
      data.sets.push(...sets);
      save();
      toast(sets.length === 1 ? `Set „${sets[0].title}“ geladen.` : `${plural(sets.length, 'Set', 'Sets')} geladen.`);
      renderHome();
    } catch (err) {
      toast(err instanceof SyntaxError ? 'Diese Datei ist keine gültige Free-Quiz-Datei.' : err.message, true);
    }
  }

  // ---------- Set-Übersicht ----------

  function renderSet(set) {
    const st = FQ.setStats(set.cards);
    const fc = FQ.flashCounts(set.cards);
    const hasCards = set.cards.length > 0;
    document.title = `${set.title} · Free Quiz`;
    const ico = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const todo = st.total - st.known;
    app.innerHTML = `
      <section class="set-hero">
        <a class="back" href="#/">‹ Alle Sets</a>
        <div class="set-top">
        <div>
          <h1 class="set-title">${esc(set.title)}</h1>
          <p class="set-meta">${subjectTag(set)}${plural(set.cards.length, 'Begriff', 'Begriffe')}</p>
        </div>
        <div class="round-actions">
          <a class="round-btn" href="#/edit/${set.id}" title="Bearbeiten" aria-label="Bearbeiten">${ico('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>')}</a>
          ${hasCards ? `<button class="round-btn" id="shareBtn" type="button" title="Teilen" aria-label="Teilen">${ico('<path d="M13.5 5l7.5 6.5-7.5 6.5v-4C8.5 14 5.5 15.5 3 19c.6-5.8 4-9.5 10.5-10z"/>')}</button>` : ''}
          <a class="round-btn" href="#/edit/${set.id}" title="Karten hinzufügen" aria-label="Karten hinzufügen">${ico('<path d="M12 5v14M5 12h14"/>')}</a>
          ${hasCards ? `<button class="round-btn" id="resetBtn" type="button" title="Lernfortschritt zurücksetzen" aria-label="Lernfortschritt zurücksetzen">${ico('<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>')}</button>` : ''}
          <button class="round-btn danger" id="deleteSetBtn" type="button" title="Set löschen" aria-label="Set löschen">${ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button>
        </div>
        </div>
        ${hasCards ? `
        <div class="modes">
          <a class="mode" href="#/cards/${set.id}">
            <svg class="mode-art" viewBox="0 0 64 48" aria-hidden="true"><rect x="10" y="6" width="38" height="26" rx="5" class="a2"/><rect x="16" y="14" width="38" height="26" rx="5" class="a1"/><path d="M23 24h18M23 31h11" class="ln"/></svg>
            <span class="mode-text"><strong>Karteikarten</strong><span class="mode-sub">${fc.known ? `${fc.known}/${st.total} gekonnt` : 'Umdrehen'}</span></span>
          </a>
          <a class="mode" href="#/learn/${set.id}">
            <svg class="mode-art" viewBox="0 0 64 48" aria-hidden="true"><path d="M10 40h44" class="ln2"/><path d="M18 34l4-10 20-20 6 6-20 20z" class="a1"/><path d="M38 8l6 6" class="ln"/><circle cx="14" cy="40" r="3" class="a2"/></svg>
            <span class="mode-text"><strong>Lernen</strong><span class="mode-sub">${todo ? `${todo} zu lernen` : 'Alles gelernt ✓'}</span></span>
          </a>
          ${set.cards.length >= 2 ? `
          <a class="mode" href="#/choice/${set.id}">
            <svg class="mode-art" viewBox="0 0 64 48" aria-hidden="true"><rect x="8" y="5" width="48" height="10" rx="5" class="a2"/><rect x="8" y="19" width="48" height="10" rx="5" class="a1"/><rect x="8" y="33" width="48" height="10" rx="5" class="a2"/><path d="M14 24l3 3 5-6" class="ck"/></svg>
            <span class="mode-text"><strong>Multiple Choice</strong><span class="mode-sub">Auswählen</span></span>
          </a>` : ''}
        </div>` : ''}
      </section>
      ${hasCards ? `
      <div class="stats">
        <div><span class="num">${st.new}</span>Neu</div>
        <div><span class="num learning">${st.learning}</span>Am Lernen</div>
        <div><span class="num known">${st.known}</span>Gekonnt</div>
      </div>
      ${progressBar(st, 'large')}` : '<p class="empty">Dieses Set hat noch keine Karten. <a href="#/edit/' + set.id + '">Jetzt Karten hinzufügen</a></p>'}
      ${cardGroups(set.cards, fc)}
      ${hasCards ? `<div class="center list-foot"><a class="btn primary wide" href="#/edit/${set.id}">Karten hinzufügen oder entfernen</a></div>` : ''}`;

    $('#deleteSetBtn').onclick = async () => {
      if (await deleteSet(set)) location.hash = '#/';
    };
    const shareBtn = $('#shareBtn');
    if (shareBtn) shareBtn.onclick = () => openShareDialog(set);

    const resetBtn = $('#resetBtn');
    if (resetBtn) resetBtn.onclick = async () => {
      const ok = await confirmDialog({
        title: 'Lernfortschritt zurücksetzen?',
        text: 'Alle Karten gelten dann wieder als neu, in allen Modi.',
        confirmLabel: 'Zurücksetzen',
        danger: true,
      });
      if (!ok) return;
      set.cards.forEach((c) => { c.progress = null; });
      touch(set);
      renderSet(set);
      toast('Fortschritt zurückgesetzt.');
    };
  }

  // Kartenliste, aufgeteilt nach Fortschritt (Am Lernen / Gekonnt / Neu)
  function cardGroups(cards, fc) {
    const list = (items) => `<ul class="card-list set-cards">
      ${items.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span>${learnState(c)}</li>`).join('')}
    </ul>`;
    if (!fc.known && !fc.learning) {
      return `<h2>${plural(cards.length, 'Karte', 'Karten')}</h2>${list(cards)}`;
    }
    const groups = [
      ['learning', 'Am Lernen', cards.filter((c) => FQ.cardState(c) === 'learning')],
      ['known', 'Gekonnt', cards.filter((c) => FQ.cardState(c) === 'known')],
      ['unseen', 'Neu', cards.filter((c) => FQ.cardState(c) === 'new')],
    ];
    return groups.filter(([, , items]) => items.length).map(([key, title, items]) => `
      <h2 class="group-head ${key}"><span class="dot"></span>${title} <span class="muted">${items.length}</span></h2>
      ${list(items)}`).join('');
  }

  // ---------- Editor ----------

  function renderEditor(set) {
    const isNew = !set;
    const backHref = isNew ? '#/' : `#/set/${set.id}`;
    const subjects = allSubjects();
    const current = FQ.cleanSubject(set ? set.subject : homeSubject).toLowerCase();
    document.title = `${isNew ? 'Neues Set' : 'Bearbeiten'} · Free Quiz`;
    app.innerHTML = `
      <a class="back" href="${backHref}">‹ ${isNew ? 'Alle Sets' : 'Zurück zum Set'}</a>
      <h1>${isNew ? 'Neues Lernset' : 'Set bearbeiten'}</h1>
      <label class="field"><span>Titel</span>
        <input id="title" maxlength="120" placeholder="z. B. Englisch Unit 3" value="${esc(set ? set.title : '')}">
      </label>
      ${subjects.length ? `<label class="field"><span>Fach</span>
        <select id="subject"><option value="">Ohne Fach</option>${subjects.map((s) => `<option value="${esc(s)}" ${s.toLowerCase() === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      </label>` : ''}
      <details class="import" id="importBox" ${isNew ? 'open' : ''}>
        <summary>Vokabeln einfügen</summary>
        <div class="tabs" role="tablist">
          <button class="tab active" type="button" role="tab" data-mode="one" aria-selected="true">Ein Text</button>
          <button class="tab" type="button" role="tab" data-mode="two" aria-selected="false">Zwei Spalten<span class="wide-only"> getrennt</span></button>
          <button class="tab" type="button" role="tab" data-mode="pdf" aria-selected="false">PDF</button>
        </div>
        <div class="tab-pane" data-pane="one">
          <p class="muted small">Kopierten Text hier einfügen (Ctrl+V), z. B. mit PowerToys Text Extractor (<kbd>Win</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd>)
            von einem Arbeitsblatt. Free Quiz erkennt beide Formate: eine Karte pro Zeile wie <code>boss - Chef</code>,
            oder erst alle Begriffe und danach alle Definitionen.</p>
          <textarea id="bulk" rows="6" placeholder="boss&#10;brush&#10;…&#10;Chef&#10;bürsten&#10;…"></textarea>
          <button class="btn" id="bulkBtn" type="button">Vorschau anzeigen</button>
        </div>
        <div class="tab-pane" data-pane="two" hidden>
          <p class="muted small">Am zuverlässigsten: Markiere mit <kbd>Win</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> zuerst nur die Spalte
            mit den Begriffen und füge sie links ein, dann die Spalte mit den Definitionen rechts. Eine Zeile pro Vokabel.</p>
          <div class="two-cols">
            <label><span>Begriffe</span><textarea id="colTerms" rows="8" placeholder="boss&#10;bürsten&#10;…"></textarea></label>
            <label><span>Definitionen</span><textarea id="colDefs" rows="8" placeholder="Chef&#10;brush&#10;…"></textarea></label>
          </div>
          <button class="btn" id="colsBtn" type="button">Vorschau anzeigen</button>
        </div>
        <div class="tab-pane" data-pane="pdf" hidden>
          <p class="muted small">PDF mit einer Vokabelliste auswählen, z. B. ein Arbeitsblatt. Free Quiz liest den Text
            direkt auf deinem Gerät, nichts wird hochgeladen. Begriffe links und Definitionen rechts werden automatisch zugeordnet.</p>
          <p class="muted quizlet-hint"><strong>Von Quizlet:</strong> Speichere das Set dort als PDF und wähle es hier aus. <a href="#/anleitung" target="_blank" rel="noopener">Anleitung mit Bildern</a></p>
          <label class="drop-zone" id="dropZone">
            <input type="file" id="pdfFile" accept="application/pdf,.pdf" multiple hidden>
            <span class="drop-icon" aria-hidden="true"></span>
            <strong>PDF auswählen</strong>
            <span class="muted small">oder hierher ziehen · mehrere PDFs möglich</span>
          </label>
          <div class="ocr-status" id="pdfStatus" hidden>
            <p id="pdfText"></p>
            <div class="bar thin"><span class="known" id="pdfBar"></span></div>
            <button class="btn subtle small" id="pdfCancel" type="button">Abbrechen</button>
          </div>
        </div>
      </details>
      <section id="preview" class="preview" hidden></section>
      <div class="edit-head"><span></span><span>Begriff</span><span>Definition</span><span></span></div>
      <div id="rows"></div>
      <button class="btn add" id="addRow" type="button">+ Karte hinzufügen</button>
      <p class="muted hint">Tipp: Mehrere richtige Antworten mit <code>/</code> trennen, z. B. <code>fast / quick</code>.
        Mit der Tabulator-Taste in der letzten Zeile kommt automatisch eine neue Karte dazu.</p>
      <div class="sticky-actions">
        ${isNew ? '' : '<button class="btn danger" id="deleteBtn" type="button">Set löschen</button>'}
        <span class="spacer"></span>
        <a class="btn" href="${backHref}">Abbrechen</a>
        <button class="btn primary" id="saveBtn" type="button">Speichern</button>
      </div>`;

    const rows = $('#rows');

    const autoGrow = (el) => {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    };
    const renumber = () => rows.querySelectorAll('.edit-row .num').forEach((n, i) => { n.textContent = i + 1; });

    function addRow(card = {}, focus = false) {
      const div = document.createElement('div');
      div.className = 'edit-row';
      div.dataset.id = card.id || '';
      div.innerHTML = `<span class="num"></span>
        <textarea class="term" rows="1" placeholder="Begriff" aria-label="Begriff">${esc(card.term)}</textarea>
        <textarea class="def" rows="1" placeholder="Definition" aria-label="Definition">${esc(card.definition)}</textarea>
        <button class="icon-btn del" type="button" title="Karte entfernen" aria-label="Karte entfernen">✕</button>`;
      if (focus) div.classList.add('row-new'); // von Hand hinzugefügt -> reinschieben
      rows.appendChild(div);
      renumber();
      div.querySelectorAll('textarea').forEach(autoGrow);
      if (focus) div.querySelector('.term').focus();
      return div;
    }

    const isEmptyRow = (r) => !r.querySelector('.term').value.trim() && !r.querySelector('.def').value.trim();

    (set && set.cards.length ? set.cards : [{}, {}, {}]).forEach((c) => addRow(c));
    // Textareas wachsen erst richtig, wenn die Seite sichtbar ist
    requestAnimationFrame(() => rows.querySelectorAll('textarea').forEach(autoGrow));
    if (isNew) $('#title').focus();

    rows.addEventListener('input', (e) => {
      if (e.target.tagName === 'TEXTAREA') {
        autoGrow(e.target);
        e.target.closest('.edit-row').classList.remove('invalid');
      }
    });
    rows.addEventListener('click', (e) => {
      const del = e.target.closest('.del');
      if (!del) return;
      const row = del.closest('.edit-row');
      if (row.classList.contains('row-out')) return;
      if (rows.children.length > 1) {
        row.classList.add('row-out');
        setTimeout(() => { row.remove(); renumber(); }, reducedMotion() ? 0 : 220);
      } else {
        row.querySelectorAll('textarea').forEach((t) => { t.value = ''; autoGrow(t); });
      }
    });
    rows.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && e.target.classList.contains('def')
        && e.target.closest('.edit-row') === rows.lastElementChild) {
        e.preventDefault();
        addRow({}, true);
      }
    });

    $('#addRow').onclick = () => addRow({}, true);

    // ----- Vokabeln einfügen: erkennen, Vorschau, korrigieren -----

    const importBox = $('#importBox');
    const preview = $('#preview');
    let pv = null; // { terms: [], defs: [], fromBlock: bool }

    importBox.querySelectorAll('.tab').forEach((tab) => {
      tab.onclick = () => {
        importBox.querySelectorAll('.tab').forEach((t) => {
          t.classList.toggle('active', t === tab);
          t.setAttribute('aria-selected', t === tab);
        });
        importBox.querySelectorAll('.tab-pane').forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.mode; });
      };
    });

    function analyzeText(text) {
      if (!text.trim()) {
        toast('Zuerst Text einfügen.', true);
        return;
      }
      if (FQ.looksLikeBlocks(text)) {
        const { terms, defs } = FQ.splitBlocks(text);
        openPreview(terms, defs, true);
        return;
      }
      const { cards, skipped } = FQ.parseImport(text);
      if (!cards.length) {
        toast('Keine Vokabeln erkannt.', true);
        return;
      }
      openPreview(cards.map((c) => c.term), cards.map((c) => c.definition), false);
      if (skipped.length) toast(`Zeile ${skipped.join(', ')} ohne Trennzeichen, bitte prüfen.`, true);
    }

    $('#bulkBtn').onclick = () => analyzeText($('#bulk').value);
    // Direkt nach dem Einfügen automatisch die Vorschau zeigen
    $('#bulk').addEventListener('paste', () => setTimeout(() => analyzeText($('#bulk').value), 0));

    $('#colsBtn').onclick = () => {
      const terms = FQ.cleanLines($('#colTerms').value);
      const defs = FQ.cleanLines($('#colDefs').value);
      if (!terms.length || !defs.length) {
        toast('Bitte beide Spalten ausfüllen.', true);
        return;
      }
      openPreview(terms, defs, false);
    };

    // ----- PDF: Text auslesen, Spalten erkennen, in die Vorschau -----

    let pdfJob = null;
    const pdfStatus = $('#pdfStatus');
    const dropZone = $('#dropZone');
    const isPdf = (f) => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name));

    function finishPdf(job) {
      if (pdfJob === job) pdfJob = null;
      pdfStatus.hidden = true;
      dropZone.classList.remove('busy');
    }

    async function importPdfs(files) {
      files = files.filter(isPdf);
      if (!files.length) {
        toast('Bitte eine PDF-Datei auswählen.', true);
        return;
      }
      if (pdfJob) pdfJob.cancelled = true;
      const job = { cancelled: false };
      pdfJob = job;
      const status = (text, frac) => {
        if (pdfJob !== job || job.cancelled) return;
        pdfStatus.hidden = false;
        $('#pdfText').textContent = text;
        $('#pdfBar').style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
      };
      importBox.open = true;
      importBox.querySelector('.tab[data-mode="pdf"]').click();
      dropZone.classList.add('busy');

      try {
        const pages = [];
        for (const file of files) {
          pages.push(...await PDF.readPages(file, job, status));
          if (job.cancelled) return;
        }
        finishPdf(job);
        if (!pages.some((words) => words.length)) {
          toast('In diesem PDF ist kein Text, nur ein Bild (z. B. ein Scan). Das geht leider nicht.', true);
          return;
        }
        usePdfResults(pages.map((words) => FQ.layoutPairs(words)));
      } catch (err) {
        if (job.cancelled) return;
        console.error(err);
        finishPdf(job);
        toast('Das PDF konnte nicht gelesen werden. Bist du online? Beim ersten Mal muss der PDF-Leser geladen werden.', true);
      } finally {
        if (pdfJob === job) finishPdf(job);
      }
    }

    function usePdfResults(results) {
      // Name des Quizlet-Sets übernehmen, wenn noch kein Titel da ist
      const named = results.find((r) => r.title);
      const titleField = $('#title');
      if (named && !titleField.value.trim()) {
        titleField.value = named.title.slice(0, titleField.maxLength > 0 ? titleField.maxLength : 200);
        titleField.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (!results.some((r) => r.columns)) {
        const text = results.flatMap((r) => r.lines).join('\n');
        $('#bulk').value = text; // Zum Nachschauen auch im Reiter „Ein Text“
        analyzeText(text);
        return;
      }
      const pairs = [];
      let missed = 0;
      results.forEach((r) => {
        if (r.columns) { pairs.push(...r.pairs); return; }
        const { cards, skipped } = FQ.parseImport(r.lines.join('\n'));
        cards.forEach((c) => pairs.push([c.term, c.definition]));
        missed += skipped.length;
      });
      openPreview(pairs.map((p) => p[0]), pairs.map((p) => p[1]), false, results.every((r) => r.columns && r.title));
      if (missed) toast(`${plural(pairs.length, 'Zeile', 'Zeilen')} erkannt, ${plural(missed, 'Zeile', 'Zeilen')} nicht. Bitte mit dem PDF vergleichen.`, true);
      else toast(`${plural(pairs.length, 'Zeile', 'Zeilen')} erkannt. Bitte in der Vorschau prüfen.`);
    }

    $('#pdfFile').onchange = (e) => {
      importPdfs([...e.target.files]);
      e.target.value = '';
    };
    $('#pdfCancel').onclick = () => {
      if (pdfJob) {
        pdfJob.cancelled = true;
        finishPdf(pdfJob);
      }
    };
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('over'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('over');
      importPdfs([...e.dataTransfer.files]);
    });
    cleanup.push(() => { if (pdfJob) pdfJob.cancelled = true; });

    // Ctrl+V irgendwo auf der Seite (nicht in einem Feld) = Text einfügen
    const onPaste = (e) => {
      const el = document.activeElement;
      const tag = el && el.tagName;
      // Im Titelfeld nur einzeiliger Text; eine ganze Liste geht in den Import
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && !(el.id === 'title')) return;
      const text = e.clipboardData && e.clipboardData.getData('text');
      if (!text || FQ.cleanLines(text).length < 2) return;
      e.preventDefault();
      importBox.open = true;
      importBox.querySelector('.tab[data-mode="one"]').click();
      $('#bulk').value = text;
      analyzeText(text);
    };
    document.addEventListener('paste', onPaste);
    cleanup.push(() => document.removeEventListener('paste', onPaste));

    // sure: Zeilenumbrüche sind schon zusammengefügt, keine Vorschläge zum Verbinden zeigen
    function openPreview(terms, defs, fromBlock, sure = false) {
      pv = { terms: terms.slice(), defs: defs.slice(), fromBlock, sure };
      renderPreview();
      preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function closePreview() {
      pv = null;
      preview.hidden = true;
      preview.innerHTML = '';
    }

    function previewCell(col, i, value, cont) {
      return `<div class="pv-cell${cont ? ' cont' : ''}">
        <input data-col="${col}" data-i="${i}" value="${esc(value)}" aria-label="${col === 'terms' ? 'Begriff' : 'Definition'} ${i + 1}"
          ${cont ? 'title="Gehört vermutlich zur Zeile darüber"' : ''}>
        <span class="pv-tools">
          ${i > 0 ? `<button class="mini${cont ? ' suggest' : ''}" type="button" data-act="merge" data-col="${col}" data-i="${i}" title="Mit der Zeile darüber verbinden">⤒</button>` : ''}
          <button class="mini" type="button" data-act="insert" data-col="${col}" data-i="${i}" title="Leere Zeile davor einfügen (der Rest rutscht nach unten)">＋</button>
          <button class="mini" type="button" data-act="remove" data-col="${col}" data-i="${i}" title="Zeile löschen (der Rest rutscht nach oben)">✕</button>
        </span>
      </div>`;
    }

    function rowClass(r) {
      if (r.term && r.def) return '';
      return r.term || r.def ? 'incomplete' : 'empty';
    }

    function previewStatus() {
      const rows = FQ.columnPairs(pv.terms, pv.defs);
      if (pv.sure) rows.forEach((r) => { r.termCont = false; r.defCont = false; });
      return {
        rows,
        complete: rows.filter((r) => r.term && r.def).length,
        incomplete: rows.filter((r) => !!r.term !== !!r.def).length,
        nTerms: pv.terms.filter((t) => t.trim()).length,
        nDefs: pv.defs.filter((d) => d.trim()).length,
      };
    }

    function renderPreview() {
      const st = previewStatus();
      const hasCont = st.rows.some((r) => r.termCont || r.defCont);
      preview.hidden = false;
      preview.innerHTML = `
        <div class="pv-head">
          <h2>Vorschau</h2>
          <p class="muted">Prüfe, ob Begriff und Definition jeweils zusammenpassen. Tippfehler kannst du direkt im Feld korrigieren.</p>
          <p class="pv-count" id="pvCount"></p>
          ${hasCont ? '<p class="pv-hint"><span class="swatch"></span><span>Orange Zeilen gehören vermutlich zur Zeile darüber. Mit <b>⤒</b> verbindest du sie.</span></p>' : ''}
          ${pv.fromBlock ? `
            <div class="pv-boundary">
              <span class="muted small">Grenze zwischen Begriffen und Definitionen verschieben:</span>
              <button class="btn small" type="button" data-act="bound" data-dir="-1">◀ eine Zeile früher</button>
              <button class="btn small" type="button" data-act="bound" data-dir="1">eine Zeile später ▶</button>
            </div>` : ''}
        </div>
        <div class="pv-table">
          <div class="pv-row pv-labels"><span></span><span>Begriff</span><span></span><span>Definition</span></div>
          ${st.rows.map((r, i) => `
            <div class="pv-row ${rowClass(r)}" data-row="${i}">
              <span class="num">${i + 1}</span>
              ${previewCell('terms', i, r.term, r.termCont)}
              <button class="icon-btn swap" type="button" data-act="swap" data-i="${i}" title="Begriff und Definition tauschen">⇄</button>
              ${previewCell('defs', i, r.def, r.defCont)}
            </div>`).join('')}
        </div>
        <div class="pv-actions">
          <span class="muted small" id="pvSkip"></span>
          <span class="spacer"></span>
          <button class="btn" type="button" data-act="cancel">Abbrechen</button>
          <button class="btn primary" type="button" data-act="apply" id="pvApply"></button>
        </div>`;
      updatePreviewStatus(st);
    }

    // Zähler und Knopf aktualisieren, ohne alles neu zu zeichnen (Fokus bleibt im Feld)
    function updatePreviewStatus(st = previewStatus()) {
      const count = $('#pvCount');
      if (st.nTerms === st.nDefs) {
        count.className = 'pv-count ok';
        count.textContent = `✓ ${st.nTerms} Begriffe und ${st.nDefs} Definitionen, die Anzahl passt.`;
      } else {
        count.className = 'pv-count warn';
        count.textContent = `⚠ ${st.nTerms} Begriffe, aber ${st.nDefs} Definitionen. Irgendwo ist eine Zeile verrutscht.`;
      }
      $('#pvSkip').textContent = st.incomplete
        ? `${plural(st.incomplete, 'unvollständige Zeile wird', 'unvollständige Zeilen werden')} übersprungen`
        : '';
      const apply = $('#pvApply');
      apply.textContent = `${plural(st.complete, 'Karte', 'Karten')} übernehmen`;
      apply.disabled = st.complete === 0;
      preview.querySelectorAll('.pv-row[data-row]').forEach((rowEl) => {
        const r = st.rows[+rowEl.dataset.row];
        if (r) rowEl.className = `pv-row ${rowClass(r)}`;
      });
    }

    preview.addEventListener('input', (e) => {
      const input = e.target.closest('input[data-col]');
      if (!input || !pv) return;
      const col = pv[input.dataset.col];
      const i = +input.dataset.i;
      while (col.length <= i) col.push('');
      col[i] = input.value;
      updatePreviewStatus();
    });

    preview.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || !pv) return;
      const { act, col } = btn.dataset;
      const i = +btn.dataset.i;
      if (act === 'merge') pv[col] = FQ.mergeLine(pv[col], i);
      else if (act === 'insert') pv[col] = FQ.insertLine(pv[col], i);
      else if (act === 'remove') pv[col] = FQ.removeLine(pv[col], i);
      else if (act === 'swap') Object.assign(pv, FQ.swapPair(pv.terms, pv.defs, i));
      else if (act === 'bound') Object.assign(pv, FQ.shiftBoundary(pv.terms, pv.defs, +btn.dataset.dir));
      else if (act === 'cancel') return closePreview();
      else if (act === 'apply') return applyPreview();
      const y = window.scrollY;
      renderPreview();
      window.scrollTo(0, y); // Position halten, damit man weiterarbeiten kann
    });

    function applyPreview() {
      const cards = FQ.pairsToCards(pv.terms, pv.defs);
      if (!cards.length) return;
      [...rows.children].filter(isEmptyRow).forEach((r) => r.remove());
      cards.forEach((c) => addRow(c));
      closePreview();
      $('#bulk').value = '';
      $('#colTerms').value = '';
      $('#colDefs').value = '';
      importBox.open = false;
      toast(`${plural(cards.length, 'Karte', 'Karten')} übernommen. Vergiss nicht zu speichern.`);
      rows.lastElementChild.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    $('#saveBtn').onclick = () => {
      const title = $('#title').value.trim() || 'Ohne Titel';
      const collected = [];
      let incomplete = 0;
      rows.querySelectorAll('.edit-row').forEach((r) => {
        const term = r.querySelector('.term').value.trim();
        const definition = r.querySelector('.def').value.trim();
        r.classList.remove('invalid');
        if (!term && !definition) return;
        if (!term || !definition) {
          incomplete++;
          r.classList.add('invalid');
          return;
        }
        collected.push({ id: r.dataset.id, term, definition });
      });
      if (incomplete) {
        toast(`${plural(incomplete, 'Karte ist', 'Karten sind')} unvollständig. Bitte Begriff und Definition ausfüllen.`, true);
        return;
      }
      if (!collected.length) {
        toast('Bitte mindestens eine Karte eingeben.', true);
        return;
      }

      // Fortschritt behalten, solange sich die Karte nicht verändert hat
      const old = new Map((set ? set.cards : []).map((c) => [c.id, c]));
      const cards = collected.map((c) => {
        const prev = old.get(c.id);
        const unchanged = prev && prev.term === c.term && prev.definition === c.definition;
        return {
          id: prev ? prev.id : FQ.uid(),
          term: c.term,
          definition: c.definition,
          progress: unchanged ? prev.progress : null,
        };
      });

      const subject = $('#subject') ? $('#subject').value : '';
      data.settings.subjects = subjects; // ein Fach bleibt, auch wenn sein letztes Set wechselt
      let target = set;
      if (isNew) {
        target = newSet(title, []);
        data.sets.push(target);
      }
      target.title = title;
      if (subject) target.subject = subject; else delete target.subject;
      if (homeSubject !== null && !inSubject(target, homeSubject)) homeSubject = null; // sonst wäre das Set auf der Startseite versteckt
      target.cards = cards;
      touch(target);
      toast('Gespeichert.');
      location.hash = `#/set/${target.id}`;
    };

    const deleteBtn = $('#deleteBtn');
    if (deleteBtn) deleteBtn.onclick = async () => {
      if (await deleteSet(set)) location.hash = '#/';
    };
  }

  // ---------- Karteikarten ----------
  // Wischen nach rechts = "Kann ich", nach links = "Noch lernen".
  // Nach jeder Runde kommen die "Noch lernen"-Karten nochmal, bis alle sitzen.

  function renderFlashcards(set) {
    if (!set.cards.length) { location.hash = `#/set/${set.id}`; return; }
    document.title = `Karteikarten · ${set.title}`;

    const byId = new Map(set.cards.map((c) => [c.id, c]));
    const allIds = () => set.cards.map((c) => c.id);
    let s = null;          // aktuelle Übung (FQ.flashSession)
    let phase = 'start';   // 'start' | 'play' | 'summary'
    let busy = false;      // während eine Karte wegfliegt
    let flipped = false;
    let flyTimer = null;
    cleanup.push(() => clearTimeout(flyTimer));

    app.innerHTML = `
      <a class="back" href="#/set/${set.id}">‹ ${esc(set.title)}</a>
      <div class="fc-wrap" id="fc"></div>`;
    const wrap = $('#fc');

    // ----- Startauswahl -----

    function startScreen() {
      const counts = FQ.flashCounts(set.cards);
      if (!counts.known) return start(allIds()); // noch nichts gekonnt -> direkt alle
      phase = 'start';
      const todo = set.cards.filter((c) => !FQ.isKnown(c)).map((c) => c.id);
      wrap.innerHTML = `
        <div class="stage summary">
          <h2>Karteikarten</h2>
          ${piles(todo.length, counts.known)}
          ${todo.length
            ? '<p class="muted">Übe die Karten, die du noch nicht kannst, oder geh alle nochmal durch.</p>'
            : '<p class="muted">Du kannst schon alle Karten. Willst du sie nochmal durchgehen?</p>'}
          <div class="row-actions center">
            <button class="btn ${todo.length ? '' : 'primary'}" id="allBtn" type="button">Alle ${plural(set.cards.length, 'Karte', 'Karten')}</button>
            ${todo.length ? `<button class="btn primary" id="todoBtn" type="button">Noch zu lernende üben (${todo.length})</button>` : ''}
          </div>
        </div>`;
      $('#allBtn').onclick = () => start(allIds());
      const todoBtn = $('#todoBtn');
      if (todoBtn) todoBtn.onclick = () => start(todo);
    }

    function start(ids) {
      s = FQ.flashSession(ids);
      renderPlay();
    }

    // ----- Karten durchgehen -----

    function renderPlay() {
      phase = 'play';
      busy = false;
      wrap.innerHTML = `
        <div class="fc-top">
          <span id="counter" class="counter"></span>
          <div class="row-actions">
            <button class="btn small" id="shuffleBtn" type="button">Mischen</button>
            <button class="btn small" id="swapBtn" type="button">Seiten tauschen</button>
          </div>
        </div>
        <div class="bar thin"><span class="known" id="fcBar"></span></div>
        <div class="flashcard" id="card" tabindex="0"
             aria-label="Karteikarte. Antippen zum Umdrehen, nach rechts wischen: kann ich, nach links: noch lernen.">
          <div class="face front"><span class="label"></span><div class="text"></div></div>
          <div class="face back"><span class="label"></span><div class="text"></div></div>
          <div class="swipe-tag left" aria-hidden="true">Noch lernen</div>
          <div class="swipe-tag right" aria-hidden="true">Kann ich</div>
        </div>
        <p class="muted center small">
          <span class="hint-desktop">Klicken oder Leertaste: umdrehen · Ziehen oder ← →: einordnen</span>
          <span class="hint-touch">Antippen: umdrehen · Nach links/rechts wischen: einordnen</span>
        </p>
        <div class="fc-sort">
          <button class="sort-btn learning" id="learnBtn" type="button"><span class="count" id="learnCount">0</span>Noch lernen</button>
          <button class="icon-btn undo" id="undoBtn" type="button" title="Rückgängig (Rücktaste)" aria-label="Rückgängig">↶</button>
          <button class="sort-btn known" id="knownBtn" type="button">Kann ich<span class="count" id="knownCount">0</span></button>
        </div>`;

      const cardEl = $('#card');
      const tagLeft = cardEl.querySelector('.swipe-tag.left');
      const tagRight = cardEl.querySelector('.swipe-tag.right');

      $('#learnBtn').onclick = () => mark('learning');
      $('#knownBtn').onclick = () => mark('known');
      $('#undoBtn').onclick = undo;
      $('#shuffleBtn').onclick = () => {
        // nur die restlichen Karten dieser Runde mischen
        s.queue = s.queue.slice(0, s.pos).concat(FQ.shuffle(s.queue.slice(s.pos)));
        resetCard();
        show();
        toast('Restliche Karten gemischt.');
      };
      $('#swapBtn').onclick = () => {
        data.settings.cardsReverse = !data.settings.cardsReverse;
        save();
        resetCard();
        show();
      };

      // Ziehen mit Finger oder Maus
      let drag = null;
      cardEl.addEventListener('pointerdown', (e) => {
        if (busy || e.button !== 0) return;
        drag = { x: e.clientX, dx: 0, moved: false };
        cardEl.setPointerCapture(e.pointerId);
        cardEl.classList.add('dragging');
      });
      cardEl.addEventListener('pointermove', (e) => {
        if (!drag) return;
        drag.dx = e.clientX - drag.x;
        if (Math.abs(drag.dx) > 6) drag.moved = true;
        if (!drag.moved) return;
        cardEl.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 18}deg)`;
        const strength = Math.min(Math.abs(drag.dx) / 110, 1);
        tagLeft.style.opacity = drag.dx < 0 ? strength : 0;
        tagRight.style.opacity = drag.dx > 0 ? strength : 0;
      });
      const endDrag = (cancelled) => {
        if (!drag) return;
        const { dx, moved } = drag;
        drag = null;
        cardEl.classList.remove('dragging');
        const threshold = Math.min(110, cardEl.offsetWidth * 0.25);
        if (!cancelled && moved && Math.abs(dx) >= threshold) {
          mark(dx > 0 ? 'known' : 'learning');
          return;
        }
        cardEl.style.transform = '';
        tagLeft.style.opacity = 0;
        tagRight.style.opacity = 0;
        if (!cancelled && !moved) flip();
      };
      cardEl.addEventListener('pointerup', () => endDrag(false));
      cardEl.addEventListener('pointercancel', () => endDrag(true));

      show();
    }

    function show() {
      if (FQ.flashRoundDone(s)) return roundSummary();
      const c = byId.get(FQ.flashCurrent(s));
      const reverse = !!data.settings.cardsReverse;
      const sides = reverse
        ? [['Definition', c.definition], ['Begriff', c.term]]
        : [['Begriff', c.term], ['Definition', c.definition]];
      const cardEl = $('#card');
      cardEl.querySelector('.front .label').textContent = sides[0][0];
      cardEl.querySelector('.front .text').textContent = sides[0][1];
      cardEl.querySelector('.back .label').textContent = sides[1][0];
      cardEl.querySelector('.back .text').textContent = sides[1][1];
      $('#counter').textContent = `${s.pos + 1} / ${s.queue.length}${s.round > 1 ? ` · Runde ${s.round}` : ''}`;
      $('#fcBar').style.width = `${(s.pos / s.queue.length) * 100}%`;
      $('#learnCount').textContent = s.learning.length;
      $('#knownCount').textContent = s.known.length;
      $('#undoBtn').disabled = s.history.length === 0;
    }

    function flip() {
      flipped = !flipped;
      $('#card').classList.toggle('flipped', flipped);
    }

    // Karte ohne Animation in die Mitte zurück und Vorderseite zeigen
    function resetCard() {
      const cardEl = $('#card');
      if (!cardEl) return;
      flipped = false;
      cardEl.classList.add('no-anim');
      cardEl.classList.remove('flipped', 'fly');
      cardEl.style.transform = '';
      cardEl.style.opacity = '';
      cardEl.querySelectorAll('.swipe-tag').forEach((t) => { t.style.opacity = 0; });
      void cardEl.offsetWidth; // Browser übernimmt den Zustand ohne Animation
      cardEl.classList.remove('no-anim');
    }

    function mark(status) {
      if (busy || phase !== 'play' || FQ.flashRoundDone(s)) return;
      busy = true;
      const card = byId.get(FQ.flashCurrent(s));
      const dir = status === 'known' ? 1 : -1;
      const cardEl = $('#card');
      cardEl.classList.add('fly');
      cardEl.querySelector(dir > 0 ? '.swipe-tag.right' : '.swipe-tag.left').style.opacity = 1;
      cardEl.style.transform = `translateX(${dir * 130}%) rotate(${dir * 14}deg)`;
      cardEl.style.opacity = 0;

      flyTimer = setTimeout(() => {
        FQ.flashMark(s, status, card.progress);
        card.progress = FQ.markCard(card.progress, status === 'known');
        touch(set);
        resetCard();
        busy = false;
        show();
        bump($(status === 'known' ? '#knownCount' : '#learnCount'));
        const next = $('#card');
        if (next) {
          next.classList.add('enter'); // nächste Karte "ploppt" rein
          next.addEventListener('animationend', () => next.classList.remove('enter'), { once: true });
        }
      }, 260);
    }

    function undo() {
      if (busy || !s || !s.history.length) return;
      const last = FQ.flashUndo(s);
      byId.get(last.id).progress = last.prev;
      touch(set);
      if (phase !== 'play') renderPlay();
      else { resetCard(); show(); }
    }

    // ----- Ende einer Runde -----

    function roundSummary() {
      phase = 'summary';
      const knownTotal = s.knownBefore + s.known.length;
      const done = s.learning.length === 0;
      const rest = s.learning.map((id) => byId.get(id));
      const pct = ((knownTotal / s.total) * 100).toFixed(1);
      let title = `Runde ${s.round} geschafft!`;
      if (done) title = s.round === 1 ? 'Du kannst alle Karten!' : 'Geschafft! Jetzt kannst du alle!';

      wrap.innerHTML = `
        <div class="stage summary">
          <div class="big-check ${done ? '' : 'partial'}" aria-hidden="true">${done ? '★' : '✓'}</div>
          <h2>${title}</h2>
          ${done
            ? `<p>Alle ${plural(s.total, 'Karte', 'Karten')} sitzen${s.round > 1 ? ` nach ${s.round} Runden` : ''}.</p>`
            : piles(s.learning.length, s.known.length)}
          <div class="bar large"><span class="known" style="width:${pct}%"></span></div>
          <p class="muted">${knownTotal} von ${plural(s.total, 'Karte', 'Karten')} kannst du in dieser Übung.</p>
          ${done ? '' : `
            <h3>Nochmal üben</h3>
            <ul class="card-list compact">
              ${rest.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`).join('')}
            </ul>`}
          <div class="row-actions center">
            ${s.history.length ? '<button class="btn subtle" id="undoBtn" type="button">↶ Letzte rückgängig</button>' : ''}
            ${done
              ? `<button class="btn" id="restartBtn" type="button">Alle nochmal</button>
                 <a class="btn primary" href="#/learn/${set.id}">Im Lernmodus testen</a>`
              : `<a class="btn" href="#/set/${set.id}">Pause</a>
                 <button class="btn primary" id="nextRoundBtn" type="button">${plural(s.learning.length, 'Karte', 'Karten')} nochmal üben <span class="keys">(Enter)</span></button>`}
          </div>
        </div>`;

      const undoBtn = $('#undoBtn');
      if (undoBtn) undoBtn.onclick = undo;
      const restartBtn = $('#restartBtn');
      if (restartBtn) restartBtn.onclick = () => start(allIds());
      const nextBtn = $('#nextRoundBtn');
      if (nextBtn) nextBtn.onclick = nextRound;
      if (done) confetti();
    }

    function nextRound() {
      FQ.flashNextRound(s);
      renderPlay();
    }

    // ----- Tastatur -----

    onKey((e) => {
      if (phase === 'play') {
        if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); flip(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); mark('known'); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); mark('learning'); }
        else if (e.key === 'Backspace') { e.preventDefault(); undo(); }
      } else if (phase === 'start') {
        const primary = $('#todoBtn') || $('#allBtn');
        if (e.key === 'Enter' && primary) { e.preventDefault(); primary.click(); }
      } else if (phase === 'summary') {
        if (e.key === 'Backspace') { e.preventDefault(); undo(); }
        else if (e.key === 'Enter' && !FQ.flashAllKnown(s)) { e.preventDefault(); nextRound(); }
      }
    });

    startScreen();
  }

  // ---------- Lernmodus ----------
  // Runden mit bis zu 10 Karten, Antwort wird eingetippt.
  // Beim ersten Versuch richtig = gekonnt -> kommt nicht mehr dran.

  function renderLearn(set) {
    if (!set.cards.length) { location.hash = `#/set/${set.id}`; return; }
    document.title = `Lernen · ${set.title}`;

    const s = {
      queue: [], roundIds: [], firstTry: new Map(),
      current: null, phase: 'ask', undo: null, timer: null, size: 10,
      mode: 'todo', pool: new Set(), done: new Set(), // done = in dieser Übung schon richtig
    };
    cleanup.push(() => clearTimeout(s.timer));

    app.innerHTML = `
      <a class="back" href="#/set/${set.id}">‹ ${esc(set.title)}</a>
      <div class="learn-top">
        <div class="bar thin grow"><span class="known" id="roundBar"></span></div>
        <label class="dir">Abfragen
          <select id="dir">
            <option value="def">Begriff → Definition</option>
            <option value="term">Definition → Begriff</option>
            <option value="mixed">Gemischt</option>
          </select>
        </label>
      </div>
      <div id="stage" class="stage"></div>`;

    const stage = $('#stage');
    const dirSel = $('#dir');
    dirSel.value = data.settings.direction || 'def';
    dirSel.onchange = () => {
      data.settings.direction = dirSel.value;
      save();
      if (s.phase === 'ask') ask();
      dirSel.blur();
    };

    // Vor dem Start: alle oder nur noch zu lernende, wie viele pro Runde?
    function startScreen() {
      s.phase = 'start';
      $('#roundBar').style.width = '0%';
      practiceStart(stage, set, {
        title: 'Lernen',
        intro: 'Tippe die Antworten ein. Was du beim ersten Versuch richtig hast, zählt als gekonnt.',
        sizeKey: 'learnSize',
        sizeLabel: 'Karten pro Runde',
        onStart: (mode, ids, size) => {
          s.mode = mode;
          s.pool = new Set(ids);
          s.done = new Set();
          s.size = size || Infinity;
          startRound();
        },
      });
    }

    // Karten, die in dieser Übung noch drankommen
    function openCards() {
      return set.cards.filter((c) => s.pool.has(c.id) && !s.done.has(c.id)
        && (s.mode === 'all' || !FQ.isKnown(c)));
    }

    function startRound() {
      s.queue = FQ.pickSession(openCards(), { size: s.size, includeKnown: true });
      s.roundIds = [...s.queue];
      s.firstTry = new Map();
      if (!s.queue.length) return startScreen();
      ask();
    }

    function updateBar() {
      const total = s.roundIds.length || 1;
      const done = s.roundIds.filter((id) => !s.queue.includes(id)).length;
      $('#roundBar').style.width = `${(done / total) * 100}%`;
    }

    function ask() {
      clearTimeout(s.timer);
      updateBar();
      if (!s.queue.length) return summary();
      const card = set.cards.find((c) => c.id === s.queue[0]);

      const dir = data.settings.direction || 'def';
      const showTerm = dir === 'def' ? true : dir === 'term' ? false : Math.random() < 0.5;
      const prompt = showTerm ? card.term : card.definition;
      s.current = {
        card,
        answer: showTerm ? card.definition : card.term,
        answerLabel: showTerm ? 'Definition' : 'Begriff',
      };
      s.phase = 'ask';

      stage.className = 'stage q-enter';
      stage.innerHTML = `
        <div class="question">
          <span class="label">${showTerm ? 'Begriff' : 'Definition'}</span>
          <div class="prompt">${esc(prompt)}</div>
        </div>
        <p class="ask-hint">Tippe ${s.current.answerLabel === 'Begriff' ? 'den Begriff' : 'die Definition'} ein</p>
        <input id="answer" class="answer-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Deine Antwort">
        <div class="row-actions">
          <button class="btn subtle" id="dontKnow" type="button">Weiß ich nicht</button>
          <span class="spacer"></span>
          <button class="btn primary" id="checkBtn" type="button">Prüfen <span class="keys">(Enter)</span></button>
        </div>
        <div id="feedback" class="feedback" aria-live="polite"></div>`;

      $('#answer').focus();
      $('#checkBtn').onclick = checkWritten;
      $('#dontKnow').onclick = () => handleAnswer('', 'wrong');
    }

    function checkWritten() {
      const given = $('#answer').value;
      if (!given.trim()) {
        $('#answer').focus();
        return;
      }
      handleAnswer(given, FQ.checkAnswer(given, s.current.answer));
    }

    function handleAnswer(given, result) {
      if (s.phase !== 'ask') return;
      s.phase = 'feedback';
      const { card } = s.current;
      const correct = result === 'correct';
      const firstAttempt = !s.firstTry.has(card.id);

      s.undo = { card, prev: card.progress, firstAttempt };
      card.progress = FQ.applyResult(card.progress, correct, firstAttempt);
      touch(set);
      if (firstAttempt) s.firstTry.set(card.id, correct);
      if (firstAttempt && correct) s.done.add(card.id);
      s.queue.shift();
      // Falsche Karten kommen in dieser Runde nach zwei anderen nochmal dran
      if (!correct) s.queue.splice(Math.min(2, s.queue.length), 0, card.id);

      showFeedback(given, result);
      updateBar();
    }

    function showFeedback(given, result) {
      const fb = $('#feedback');
      $('#answer').disabled = true;
      stage.querySelector('.row-actions').remove();

      if (result === 'correct') {
        stage.classList.add('is-right');
        fb.innerHTML = `<p class="fb-title right">✓ Richtig!</p>`;
        s.timer = setTimeout(next, 900);
        return;
      }

      stage.classList.add('is-wrong');
      fb.innerHTML = `
        <p class="fb-title wrong">${result === 'almost' ? 'Fast! Achte auf die Schreibweise.' : given ? 'Nicht ganz.' : 'Kein Problem, merk sie dir:'}</p>
        ${given ? `<p class="fb-line"><span class="muted">Deine Antwort</span><span class="given">${esc(given)}</span></p>` : ''}
        <p class="fb-line"><span class="muted">Richtig</span><strong>${esc(s.current.answer)}</strong></p>
        <div class="row-actions">
          ${given ? '<button class="btn subtle" id="overrideBtn" type="button">Ich hatte recht</button>' : ''}
          <span class="spacer"></span>
          <button class="btn primary" id="nextBtn" type="button">Weiter <span class="keys">(Enter)</span></button>
        </div>`;
      $('#nextBtn').onclick = next;
      const override = $('#overrideBtn');
      if (override) override.onclick = overrideAnswer;
    }

    // Wenn die Prüfung zu streng war (z. B. Synonym): als richtig werten
    function overrideAnswer() {
      const { card, prev, firstAttempt } = s.undo;
      card.progress = FQ.applyResult(prev, true, firstAttempt);
      if (firstAttempt) { s.firstTry.set(card.id, true); s.done.add(card.id); }
      const idx = s.queue.indexOf(card.id);
      if (idx !== -1) s.queue.splice(idx, 1);
      touch(set);
      next();
    }

    function next() {
      clearTimeout(s.timer);
      ask();
    }

    function summary() {
      s.phase = 'summary';
      const total = s.roundIds.length;
      const right = s.roundIds.filter((id) => s.firstTry.get(id)).length;
      const missed = s.roundIds.filter((id) => !s.firstTry.get(id))
        .map((id) => set.cards.find((c) => c.id === id));
      const st = FQ.setStats(set.cards);
      const open = openCards().length;
      stage.className = 'stage';
      stage.innerHTML = `
        <div class="summary">
          <div class="big-check ${open ? 'partial' : ''}" aria-hidden="true">${open ? '✓' : '★'}</div>
          <h2>${open ? (right === total ? 'Perfekte Runde!' : 'Runde geschafft!') : (s.mode === 'all' ? 'Alle Karten geschafft!' : 'Du kannst jetzt alle Karten!')}</h2>
          <p><strong>${right} von ${total}</strong> beim ersten Versuch richtig${right ? '. Die kommen nicht mehr dran.' : '.'}</p>
          ${missed.length ? `
            <h3>Kommen in der nächsten Runde wieder</h3>
            <ul class="card-list compact">
              ${missed.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`).join('')}
            </ul>` : ''}
          ${progressBar(st, 'large')}
          <p class="muted">${st.known} von ${plural(st.total, 'Karte', 'Karten')} gekonnt${open ? `, in dieser Übung noch ${open} offen` : ''}.</p>
          <div class="row-actions center">
            <a class="btn" href="#/set/${set.id}">Zur Übersicht</a>
            ${open
              ? '<button class="btn primary" id="againBtn" type="button">Nächste Runde <span class="keys">(Enter)</span></button>'
              : '<button class="btn" id="repeatBtn" type="button">Nochmal üben</button>'}
          </div>
        </div>`;
      const againBtn = $('#againBtn');
      if (againBtn) againBtn.onclick = startRound;
      if (!open || right === total) confetti();
      const repeatBtn = $('#repeatBtn');
      if (repeatBtn) repeatBtn.onclick = startScreen;
    }

    onKey((e) => {
      if (e.target === dirSel || e.key !== 'Enter') return;
      if (s.phase === 'ask') { e.preventDefault(); checkWritten(); }
      else if (s.phase === 'feedback') { e.preventDefault(); next(); }
      else if (s.phase === 'summary' && $('#againBtn')) { e.preventDefault(); startRound(); }
    });

    startScreen();
  }

  // ---------- Multiple Choice (zählt zum gemeinsamen Fortschritt) ----------

  function renderChoice(set) {
    if (set.cards.length < 2) { location.hash = `#/set/${set.id}`; return; }
    document.title = `Multiple Choice · ${set.title}`;

    const s = { ids: [], pos: 0, results: [], current: null, phase: 'start', timer: null };
    cleanup.push(() => clearTimeout(s.timer));

    app.innerHTML = `
      <a class="back" href="#/set/${set.id}">‹ ${esc(set.title)}</a>
      <div class="learn-top">
        <div class="bar thin grow"><span class="known" id="roundBar"></span></div>
        <span class="muted small mc-counter" id="counter"></span>
        <label class="dir">Abfragen
          <select id="dir">
            <option value="def">Begriff → Definition</option>
            <option value="term">Definition → Begriff</option>
            <option value="mixed">Gemischt</option>
          </select>
        </label>
      </div>
      <div id="stage" class="stage"></div>`;

    const stage = $('#stage');
    const dirSel = $('#dir');
    dirSel.value = data.settings.mcDirection || 'def';
    dirSel.onchange = () => {
      data.settings.mcDirection = dirSel.value;
      save();
      if (s.phase === 'ask') ask();
      dirSel.blur();
    };

    function updateBar() {
      const total = s.ids.length || 1;
      $('#roundBar').style.width = `${(s.results.length / total) * 100}%`;
      $('#counter').textContent = s.phase === 'ask' || s.phase === 'feedback'
        ? `${Math.min(s.results.length + (s.phase === 'ask' ? 1 : 0), s.ids.length)} / ${s.ids.length}` : '';
    }

    function startScreen() {
      s.phase = 'start';
      s.ids = [];
      s.results = [];
      updateBar();
      practiceStart(stage, set, {
        title: 'Multiple Choice',
        intro: 'Wähle bei jeder Frage die richtige Antwort aus. Richtig zählt als gekonnt, falsch als „Am Lernen“.',
        sizeKey: 'mcSize',
        sizeLabel: 'Anzahl Fragen',
        onStart: (mode, ids, size) => {
          const pool = new Set(ids);
          start(FQ.mcSession(set.cards.filter((c) => pool.has(c.id)), { size }));
        },
      });
    }

    function start(ids) {
      s.ids = ids;
      s.pos = 0;
      s.results = [];
      ask();
    }

    function ask() {
      clearTimeout(s.timer);
      if (s.pos >= s.ids.length) return summary();
      const card = set.cards.find((c) => c.id === s.ids[s.pos]);
      const dir = data.settings.mcDirection || 'def';
      const showTerm = dir === 'def' ? true : dir === 'term' ? false : Math.random() < 0.5;
      const field = showTerm ? 'definition' : 'term';
      const options = FQ.mcOptions(set.cards, card, field);
      s.current = { card, answer: card[field], options };
      s.phase = 'ask';
      updateBar();

      stage.className = 'stage q-enter';
      stage.innerHTML = `
        <div class="question">
          <span class="label">${showTerm ? 'Begriff' : 'Definition'}</span>
          <div class="prompt">${esc(showTerm ? card.term : card.definition)}</div>
        </div>
        <p class="ask-hint">Wähle ${showTerm ? 'die richtige Definition' : 'den richtigen Begriff'}</p>
        <div class="mc-options">
          ${options.map((o, i) => `
            <button class="mc-option" type="button" data-i="${i}" style="--i:${i}">
              <span class="mc-key">${i + 1}</span><span class="mc-text">${esc(o)}</span>
            </button>`).join('')}
        </div>
        <div class="row-actions mc-actions">
          <button class="btn subtle" id="dontKnow" type="button">Weiß ich nicht</button>
        </div>
        <div id="feedback" class="feedback" aria-live="polite"></div>`;

      stage.querySelectorAll('.mc-option').forEach((b) => {
        b.onclick = () => choose(Number(b.dataset.i));
      });
      $('#dontKnow').onclick = () => choose(-1);
    }

    function choose(i) {
      if (s.phase !== 'ask') return;
      s.phase = 'feedback';
      const { card, answer, options } = s.current;
      const correct = i >= 0 && options[i] === answer;
      s.results.push({ id: card.id, correct });
      card.progress = FQ.markCard(card.progress, correct);
      touch(set);
      s.pos++;

      stage.querySelectorAll('.mc-option').forEach((b, j) => {
        b.disabled = true;
        if (options[j] === answer) b.classList.add('right');
        else if (j === i) b.classList.add('wrong');
        else b.classList.add('dim');
      });
      $('.mc-actions').remove();
      updateBar();

      const fb = $('#feedback');
      if (correct) {
        stage.classList.add('is-right');
        fb.innerHTML = '<p class="fb-title right">✓ Richtig!</p>';
        s.timer = setTimeout(ask, 900);
        return;
      }
      stage.classList.add('is-wrong');
      fb.innerHTML = `
        <p class="fb-title wrong">${i >= 0 ? 'Leider falsch.' : 'Kein Problem, merk sie dir:'}</p>
        <p class="fb-line"><span class="muted">Richtig</span><strong>${esc(answer)}</strong></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn primary" id="nextBtn" type="button">Weiter <span class="keys">(Enter)</span></button>
        </div>`;
      $('#nextBtn').onclick = ask;
    }

    function summary() {
      s.phase = 'summary';
      updateBar();
      const total = s.results.length;
      const right = s.results.filter((r) => r.correct).length;
      const wrong = s.results.filter((r) => !r.correct);
      const pct = Math.round((right / total) * 100);
      stage.className = 'stage';
      stage.innerHTML = `
        <div class="summary">
          <div class="big-check ${right === total ? '' : 'partial'}" aria-hidden="true">${right === total ? '★' : '✓'}</div>
          <h2>${right === total ? 'Alles richtig!' : pct >= 70 ? 'Gut gemacht!' : 'Runde geschafft!'}</h2>
          <p><strong>${right} von ${total}</strong> richtig (${pct} %).</p>
          ${wrong.length ? `
            <h3>Diese waren falsch</h3>
            <ul class="card-list compact">
              ${wrong.map((r) => {
                const c = set.cards.find((x) => x.id === r.id);
                return `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`;
              }).join('')}
            </ul>` : ''}
          <div class="row-actions center">
            <a class="btn" href="#/set/${set.id}">Zur Übersicht</a>
            <button class="btn" id="newBtn" type="button">Neue Runde</button>
            ${wrong.length ? '<button class="btn primary" id="wrongBtn" type="button">Falsche nochmal <span class="keys">(Enter)</span></button>' : ''}
          </div>
        </div>`;
      $('#newBtn').onclick = startScreen;
      const wrongBtn = $('#wrongBtn');
      if (wrongBtn) wrongBtn.onclick = () => start(FQ.shuffle(wrong.map((r) => r.id)));
      if (right === total) confetti();
    }

    onKey((e) => {
      if (e.target === dirSel || e.ctrlKey || e.metaKey || e.altKey) return;
      if (s.phase === 'ask' && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (i < s.current.options.length) { e.preventDefault(); choose(i); }
      } else if (e.key === 'Enter') {
        if (s.phase === 'feedback') { e.preventDefault(); ask(); }
        else if (s.phase === 'summary' && $('#wrongBtn')) { e.preventDefault(); $('#wrongBtn').click(); }
      }
    });

    startScreen();
  }

  // ---------- Angaben für die Datenschutzerklärung ----------
  // Bitte ausfüllen, bevor Free Quiz öffentlich genutzt wird. Leere Felder werden
  // in der Datenschutzerklärung deutlich als „noch eintragen“ markiert.

  const SITE = {
    owner: 'Sebastian Schwerzer, 4056 Basel', // verantwortliche Person, z. B. 'Vorname Nachname, Ort'
    email: 'saffr0nko4la@outlook.de',        // Kontakt für Datenschutzfragen
    host: 'Cloudflare, Inc., San Francisco (USA)', // wo die Website liegt (bei Umzug anpassen)
    updated: 'Dezember 2026',
  };

  // ---------- Altersabfrage und Cookie-Banner ----------

  const AGE_KEY = 'free-quiz:age';
  const CONSENT_KEY = 'free-quiz:consent';
  const CONSENT_CATEGORIES = ['statistik'];

  const readStore = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  const writeStore = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* egal */ } };

  // Nur „Ja“ wird gespeichert. Nach „Nein“ kommt die Frage beim Neuladen wieder.
  let age = FQ.parseAge(readStore(AGE_KEY));
  if (age === 'minor') {
    age = null;
    try { localStorage.removeItem(AGE_KEY); } catch (e) { /* egal */ }
  }
  let consent = FQ.parseConsent(readStore(CONSENT_KEY), CONSENT_CATEGORIES);
  let bannerOpen = false; // auch nach der Auswahl über „Cookie-Einstellungen“ zu öffnen

  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.hidden = true;
  document.body.appendChild(gate);

  // Solange die Abfrage offen ist, kommen Tasten nicht bei der Seite darunter an
  document.addEventListener('keydown', (e) => {
    if (!gate.hidden && !gate.contains(e.target)) e.stopPropagation();
  }, true);

  // ---------- Eigene Statistik ----------
  // Zählt nur mit Zustimmung und nur auf der echten Website. Übertragen werden: Art der Seite, ob dieser
  // Browser heute zum ersten Mal da ist, Gerätetyp und ungefähre Region. Gespeichert werden Tagessummen
  // und bei angemeldeten Konten, an welchen Tagen sie da waren, wie viele Seiten sie aufgerufen haben
  // und von wann bis wann sie da waren. Nicht angemeldete Browser bekommen dafür eine Zufallsnummer (Gäste).

  const STATS_HOST = 'nostec.site';
  const STATS_DAY_KEY = 'free-quiz:stat-day';
  const GUEST_KEY = 'free-quiz:guest';
  const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
  let statsReady = false; // Verbindung steht und Anmeldung ist geklärt
  let statsQueue = [];    // Seitenaufrufe von vorher
  let lastTracked = null;

  function trackView() {
    if (location.hostname !== STATS_HOST || age !== 'adult' || !consent || !consent.statistik) return;
    if (location.hash === lastTracked) return; // dieselbe Seite nur neu gezeichnet
    lastTracked = location.hash;
    const page = FQ.statsPage(location.hash);
    if (!page) return;
    statsQueue.push(page);
    flushStats();
  }

  function flushStats() {
    if (!statsReady || !consent || !consent.statistik) return;
    statsQueue.splice(0).forEach((page) => {
      const now = new Date();
      const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const firstToday = readStore(STATS_DAY_KEY) !== today;
      if (firstToday) writeStore(STATS_DAY_KEY, today);
      sb.rpc('track_view', { page, first_today: firstToday, ...statsPlace() }).then(() => {}, () => {}); // Fehler sind egal, die Statistik darf nie stören
      if (!account) trackGuest('view', page);
    });
  }
  const statsPlace = () => ({
    device: FQ.statsDevice(Math.min(screen.width, screen.height), window.matchMedia('(pointer: coarse)').matches),
    region: FQ.statsRegion(timeZone()),
  });

  // Gäste: Die Zufallsnummer liegt nur in diesem Browser, der Server macht daraus „Gast 17“.
  // Mit einem Konto wird sie nicht verknüpft: Angemeldete schicken sie nie mit.
  // Gast wird man erst, wenn man ein Set öffnet: Wer nur kurz die Startseite ansieht, zählt nicht.
  const GUEST_PAGES = ['set', 'edit', 'cards', 'learn', 'choice'];
  let guestToken = readStore(GUEST_KEY);

  async function trackGuest(event, page) {
    // In einem anderen Tab abgelehnt?
    const saved = FQ.parseConsent(readStore(CONSENT_KEY), CONSENT_CATEGORIES);
    if (saved && !saved.statistik) return;
    if (!guestToken) guestToken = readStore(GUEST_KEY); // in einem anderen Tab vergeben?
    if (!guestToken) {
      if (!GUEST_PAGES.includes(page) || !window.crypto || !crypto.randomUUID) return;
      guestToken = crypto.randomUUID();
      writeStore(GUEST_KEY, guestToken);
    }
    lastPing = Date.now();
    try { await sb.rpc('track_guest', { guest: guestToken, event, ...statsPlace() }); } catch (e) { /* die Statistik darf nie stören */ }
  }

  // Statistik abgewählt: Angaben zu diesem Gast auf dem Server löschen. Ohne Verbindung
  // bleibt die Nummer gespeichert, dann klappt es beim nächsten Besuch.
  async function forgetGuest() {
    const guest = guestToken || readStore(GUEST_KEY);
    if (!guest || !statsReady || !consent || consent.statistik) return;
    let res;
    try { res = await sb.rpc('forget_guest', { guest }); } catch (e) { return; }
    if (res.error || consent.statistik) return;
    guestToken = null;
    try { localStorage.removeItem(GUEST_KEY); } catch (e) { /* egal */ }
  }

  function startStats() {
    statsReady = true;
    forgetGuest();
    flushStats();
  }

  // Von wann bis wann jemand da ist. Die Uhrzeiten setzt der Server.
  const SESSION_PING = 60000;   // höchstens eine Meldung pro Minute
  const SESSION_IDLE = 5 * 60000; // so lange ohne Eingabe gilt man noch als da
  let lastInput = Date.now();
  let lastPing = 0;

  async function trackSession(event) {
    if (location.hostname !== STATS_HOST || !statsReady || age !== 'adult' || !consent || !consent.statistik) return;
    if (!account) { if (event === 'ping') trackGuest('ping'); return; }
    lastPing = Date.now();
    try { await sb.rpc('track_session', { event }); } catch (e) { /* die Statistik darf nie stören */ }
  }
  function pingSession() {
    const now = Date.now();
    if (!document.hidden && now - lastInput < SESSION_IDLE && now - lastPing >= SESSION_PING - 500) trackSession('ping');
  }
  ['pointerdown', 'keydown', 'scroll'].forEach((type) => {
    window.addEventListener(type, () => { lastInput = Date.now(); }, { passive: true, capture: true });
  });
  setInterval(pingSession, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastInput = Date.now(); pingSession(); }
    else if (Date.now() - lastInput < SESSION_IDLE) trackSession('ping'); // Ende möglichst genau festhalten
  });

  function saveConsent(choice) {
    consent = FQ.makeConsent(choice, CONSENT_CATEGORIES);
    writeStore(CONSENT_KEY, JSON.stringify(consent));
    bannerOpen = false;
    if (consent.statistik) { trackView(); trackSession('open'); }
    else {
      statsQueue = [];
      lastTracked = null;
      try { localStorage.removeItem(STATS_DAY_KEY); } catch (e) { /* egal */ }
      forgetGuest();
    }
    updateGate();
  }

  function onPrivacyPage() {
    return location.hash.slice(1).split('/')[1] === 'datenschutz';
  }

  function updateGate() {
    let view = null;
    if (age === 'minor') view = 'minor';
    else if (!age) view = 'age';
    else if (!consent || bannerOpen) view = 'consent';
    // Die Datenschutzerklärung muss man immer lesen können, auch nach „Nein“
    if (onPrivacyPage()) view = null;

    document.body.classList.toggle('gate-locked', view === 'age' || view === 'minor');
    if (!view) {
      gate.hidden = true;
      gate.innerHTML = '';
      gate.dataset.view = '';
      return;
    }
    if (gate.dataset.view === view && !gate.hidden) return;
    gate.dataset.view = view;
    gate.hidden = false;
    gate.className = view === 'consent' ? 'gate gate-sheet' : 'gate gate-full';
    if (view === 'age') renderAgeQuestion();
    else if (view === 'minor') renderMinorBlock();
    else renderBanner();
  }

  function renderAgeQuestion() {
    gate.innerHTML = `
      <div class="gate-card" role="dialog" aria-modal="true" aria-labelledby="ageTitle">
        <span class="logo-mark big" aria-hidden="true"></span>
        <h2 id="ageTitle">Bist du 18 Jahre oder älter?</h2>
        <p class="muted">Free Quiz richtet sich an Personen ab 18 Jahren.</p>
        <div class="row-actions center gate-buttons">
          <button class="btn" type="button" data-age="adult">Ja</button>
          <button class="btn" type="button" data-age="minor">Nein</button>
        </div>
        <p class="small"><a href="#/datenschutz">Datenschutzerklärung</a></p>
      </div>`;
    gate.querySelectorAll('[data-age]').forEach((b) => {
      b.onclick = () => {
        age = b.dataset.age;
        if (age === 'adult') writeStore(AGE_KEY, age);
        updateGate();
      };
    });
    gate.querySelector('[data-age="adult"]').focus();
  }

  function renderMinorBlock() {
    gate.innerHTML = `
      <div class="gate-card" role="alert">
        <span class="logo-mark big" aria-hidden="true"></span>
        <h2>Dieser Dienst richtet sich an Personen ab 18 Jahren.</h2>
        <p class="muted">Du kannst Free Quiz deshalb leider nicht nutzen.</p>
        <p class="small"><a href="#/datenschutz">Datenschutzerklärung</a></p>
      </div>`;
  }

  function renderBanner() {
    // Gespeicherte Wahl gilt; beim ersten Mal ist Statistik nur in der Schweiz vorausgewählt
    const stat = consent ? consent.statistik : FQ.statsPreselected(timeZone());
    gate.innerHTML = `
      <div class="cookie-card" role="dialog" aria-modal="true" aria-labelledby="cookieTitle">
        <h2 id="cookieTitle">Cookies &amp; Tracking</h2>
        <div class="cookie-scroll" tabindex="0" role="group" aria-label="Informationen und Einstellungen">
        <p class="muted">Wir verwenden Cookies und ähnliche Technologien. Du kannst selbst entscheiden, was du erlaubst.
          Die Regler für die einzelnen Zwecke findest du weiter unten.</p>
        <h3>Was sind Cookies?</h3>
        <p class="muted">Cookies sind kleine Dateien, die eine Website in deinem Browser ablegt. Ähnlich funktioniert der lokale
          Speicher (localStorage), den Free Quiz hauptsächlich nutzt. So weiss die Seite beim nächsten Besuch noch,
          welche Sets du angelegt hast und wie weit du beim Lernen bist.</p>
        <h3>Wofür brauchen wir sie?</h3>
        <p class="muted">Ein Teil ist notwendig, damit Free Quiz überhaupt funktioniert. Statistik ist freiwillig: Sie soll uns zeigen,
          welche Seiten oft genutzt werden und wo wir etwas verbessern können.</p>
        <h3>Was wir nicht tun</h3>
        <p class="muted">Free Quiz zeigt keine Werbung, verwendet kein Marketing-Tracking und gibt keine Daten an Werbenetzwerke weiter.</p>
        <h3>Deine Wahl</h3>
        <p class="muted">Du kannst Free Quiz auch ohne Statistik vollständig nutzen. Deine Auswahl änderst du jederzeit
          unten auf der Seite über „Cookie-Einstellungen“.</p>
        <h3>Einstellungen</h3>
        <ul class="cookie-cats">
          <li>
            <div><strong>Notwendig</strong>
              <span class="muted small">Deine Lernsets, dein Fortschritt und deine Einstellungen werden in deinem Browser gespeichert,
                ebenso deine Altersangabe, diese Auswahl und, wenn du angemeldet bist, deine Anmeldung. Ohne das funktioniert Free Quiz nicht.</span></div>
            <label class="switch" title="Immer aktiv"><input type="checkbox" checked disabled><span></span><em>Immer aktiv</em></label>
          </li>
          <li>
            <div><strong>Statistik</strong>
              <span class="muted small">Wir zählen, welche Art von Seite aufgerufen wird, dazu Gerätetyp und ungefähre Region, als Summen pro Tag.
                <strong>Wenn du angemeldet bist, sieht der Betreiber auch deinen Kontonamen, deine E-Mail-Adresse und von wann bis wann du da warst</strong>
                (Datum und Uhrzeit), dazu wie viele Seiten du aufgerufen hast, aber nicht welche.
                <strong>Öffnest du ohne Anmeldung ein Set, bekommt dein Browser eine Zufallsnummer.</strong> Der Betreiber sieht dann zum Beispiel „Gast 17“ mit denselben Angaben,
                Gerätetyp und ungefährer Region, aber ohne Namen und E-Mail-Adresse. Die Zahlen liegen bei uns, nicht bei einem Werbe- oder Statistikdienst.</span></div>
            <label class="switch"><input type="checkbox" id="catStatistik" ${stat ? 'checked' : ''}><span></span><em class="sr-only">Statistik erlauben</em></label>
          </li>
        </ul>
        <p class="small"><a href="#/datenschutz">Datenschutzerklärung</a></p>
        </div>
        <div class="cookie-buttons">
          <button class="btn primary" type="button" data-choice="all">Alle akzeptieren</button>
          <button class="btn" type="button" data-choice="save">Auswahl speichern</button>
          <button class="btn" type="button" data-choice="none">Alle ablehnen</button>
        </div>
      </div>`;
    gate.querySelectorAll('[data-choice]').forEach((b) => {
      b.onclick = () => {
        const c = b.dataset.choice;
        saveConsent(c === 'save' ? { statistik: gate.querySelector('#catStatistik').checked } : c);
      };
    });
    gate.querySelector('[data-choice="none"]').focus();
  }

  document.getElementById('cookieBtn').onclick = () => {
    bannerOpen = true;
    gate.dataset.view = '';
    updateGate();
  };

  // ---------- Datenschutzerklärung ----------

  // ---------- Anleitung: Set von Quizlet übernehmen ----------

  // Bild, Breite, Höhe, Beschreibung für Screenreader
  const GUIDE_STEPS = [
    ['Set in Quizlet öffnen', 'Öffne das Lernset am Computer und klicke oben rechts auf die <strong>drei Punkte</strong>.',
      [1200, 428], 'Quizlet-Set, die drei Punkte oben rechts sind rot eingekreist'],
    ['Auf „Drucken“ klicken', 'Es geht ein Menü auf. Klicke dort auf <strong>Drucken</strong>. Du brauchst keinen Drucker.',
      [1200, 428], 'Menü der drei Punkte, „Drucken“ ist rot eingekreist'],
    ['Layout „groß“ wählen', 'Wähle links <strong>groß</strong>. Nur dieses Layout ist mit Free Quiz getestet. Das Häkchen bei „Begriffe und Definitionen austauschen“ lässt du weg.',
      [1200, 639], 'Druckseite von Quizlet, das Layout „groß“ ist rot eingekreist'],
    ['PDF speichern', 'Klicke rechts oben über der Liste auf den <strong>Doppelpfeil (1)</strong> und dann auf <strong>Speichern (2)</strong>. So sieht es in Firefox aus. In Chrome und Edge klickst du stattdessen direkt auf das Symbol zum Herunterladen oder Speichern.',
      [880, 402], 'PDF-Ansicht, der Doppelpfeil und „Speichern“ sind rot eingekreist'],
    ['In Free Quiz den Tab „PDF“ öffnen', 'Klicke in Free Quiz auf <a href="#/new"><strong>+ Neues Set</strong></a>, dann auf den Tab <strong>PDF (1)</strong> und auf <strong>PDF auswählen (2)</strong>.',
      [968, 782], 'Neues Lernset in Free Quiz, der Tab „PDF“ und „PDF auswählen“ sind rot eingekreist'],
    ['Datei auswählen', 'Wähle das <strong>gespeicherte PDF (1)</strong>, meistens liegt es in den Downloads und heisst „document.pdf“. Klicke auf <strong>Öffnen (2)</strong>.',
      [1188, 762], 'Dateifenster, das PDF und „Öffnen“ sind rot eingekreist, andere Dateien sind unkenntlich gemacht'],
    ['Prüfen und speichern', 'Den Titel setzt Free Quiz selbst ein. Schau in der Vorschau, ob Begriff und Definition zusammenpassen, und klicke auf <strong>Karten übernehmen (1)</strong>. Zum Schluss klickst du auf <strong>Speichern (2)</strong>.',
      [875, 728], 'Vorschau in Free Quiz, „Karten übernehmen“ und „Speichern“ sind rot eingekreist'],
  ];

  function renderGuide() {
    document.title = 'Set von Quizlet übernehmen · Free Quiz';
    app.innerHTML = `
      <a class="back" href="#/">‹ Alle Sets</a>
      <article class="guide">
        <h1>Set von Quizlet übernehmen</h1>
        <p class="muted">So holst du ein Lernset von Quizlet in ${plural(GUIDE_STEPS.length, 'Schritt', 'Schritten')} zu Free Quiz. Am einfachsten geht es am Computer.</p>
        <ol class="guide-steps">
          ${GUIDE_STEPS.map(([title, text, [w, h], alt], i) => `<li>
            <h2>${title}</h2>
            <p>${text}</p>
            <img src="img/anleitung/${i + 1}.webp" width="${w}" height="${h}" alt="${alt}" ${i ? 'loading="lazy"' : ''}>
          </li>`).join('')}
        </ol>
        <p class="muted small">Bilder und Ton werden nicht übernommen. Sets von anderen Leuten sind zum Lernen für dich gedacht, teile sie nur weiter, wenn du das darfst.
          Free Quiz gehört nicht zu Quizlet. Quizlet ist eine Marke der Quizlet, Inc.</p>
        <a class="btn primary" href="#/new">+ Neues Set</a>
      </article>`;
  }

  function renderPrivacy() {
    document.title = 'Datenschutz · Free Quiz';
    const todo = (label) => `<mark class="todo">${label} – noch eintragen</mark>`;
    const owner = SITE.owner ? esc(SITE.owner) : todo('Name und Ort der verantwortlichen Person');
    const email = SITE.email ? `<a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a>` : todo('E-Mail-Adresse');
    const back = '<a class="back" href="#/">‹ Zurück</a>';
    app.innerHTML = `
      ${back}
      <article class="legal">
        <h1>Datenschutzerklärung</h1>
        <p class="muted">Stand: ${esc(SITE.updated)}</p>

        <h2>1. Wer ist verantwortlich?</h2>
        <p>${owner}<br>Kontakt: ${email}</p>

        <h2>2. Was Free Quiz auf deinem Gerät speichert</h2>
        <p>Free Quiz speichert im Speicher deines Browsers (localStorage):</p>
        <ul>
          <li>deine Lernsets und deinen Lernfortschritt,</li>
          <li>deine Einstellungen (Hell/Dunkel, Abfragerichtung, Anzahl Karten pro Runde),</li>
          <li>deine Antwort auf die Altersabfrage und deine Auswahl im Cookie-Banner,</li>
          <li>wenn du Statistik erlaubst: das Datum deines letzten Besuchs und, sobald du ohne Anmeldung ein Set öffnest, eine Zufallsnummer.</li>
        </ul>
        <p>Diese Daten bleiben auf deinem Gerät, ausser du meldest dich mit einem Konto an (siehe unten).
          Du kannst sie jederzeit löschen, indem du deine Sets löschst oder die Website-Daten in deinem Browser löschst.
          Bis auf das Besuchsdatum und die Zufallsnummer ist das technisch notwendig, damit Free Quiz funktioniert, und kann darum nicht abgewählt werden.</p>

        <h2>3. Hosting</h2>
        <p>Die Website wird bei <strong>${esc(SITE.host)}</strong> gehostet. Beim Aufrufen der Seite verarbeitet der Hoster
          technisch notwendige Angaben wie deine IP-Adresse, Datum und Uhrzeit sowie den verwendeten Browser,
          um die Seite auszuliefern und vor Missbrauch zu schützen (Server-Logs).
          Wir werten diese Angaben nicht aus und verbinden sie nicht mit anderen Daten.</p>

        <h2>4. PDF-Import</h2>
        <p>Wenn du ein PDF importierst, lädt Free Quiz den PDF-Leser <em>PDF.js</em> über das Content-Delivery-Netzwerk
          <strong>jsDelivr</strong>. Dabei erhält jsDelivr technisch deine IP-Adresse. Das PDF selbst wird nur auf deinem Gerät
          gelesen und nicht hochgeladen.</p>

        <h2>5. Sets teilen</h2>
        <p><strong>Per Link (nur mit Konto):</strong> Erstellst du einen Link, speichern wir eine Kopie mit Titel, Begriffen und Definitionen
          in unserer Datenbank bei Supabase in Zürich, zusammen mit deinem Konto. Dein Fortschritt gehört nicht dazu. Alle, die den Link haben
          und angemeldet sind, können die Kopie ansehen und übernehmen. Von wem sie stammt, zeigen wir ihnen nicht. Teile darum nichts Persönliches.
          Mit „Teilen beenden“, mit dem Löschen des Sets oder deines Kontos löschen wir die Kopie. Wer das Set schon übernommen hat, behält es.
          Öffnest du einen Link, bevor du angemeldet bist, merkt sich dein Browser ihn, damit du danach dort weitermachen kannst.</p>
        <p><strong>Als Datei:</strong> Free Quiz erstellt eine Datei mit Begriffen und Definitionen, ohne deinen Fortschritt.
          Wohin du sie schickst (z. B. per Messenger oder E-Mail), entscheidest du; Free Quiz selbst sendet nichts.</p>

        <h2>6. Cookies, Statistik und Tracking</h2>
        <p>Beim ersten Besuch fragt Free Quiz im Cookie-Banner nach deiner Auswahl. Weiterklicken gilt nicht als Zustimmung.
          Ist dein Gerät auf die Schweizer Zeitzone eingestellt, ist „Statistik“ vorausgewählt, sonst nicht. Aktiv wird sie erst,
          wenn du deine Auswahl bestätigst.
          Mit „Alle ablehnen“ oder dem Schalter kannst du sie jederzeit abwählen.</p>
        <ul>
          <li><strong>Notwendig:</strong> siehe Abschnitt 2, immer aktiv.</li>
          <li><strong>Statistik:</strong> nur wenn du sie erlaubst. Wir zählen selbst, ohne fremden Statistikdienst. Übertragen werden
            die Art der Seite (z. B. „Karteikarten“, nie der Titel oder Inhalt eines Sets), der Gerätetyp, die ungefähre Region
            anhand der Zeitzone und ob dein Browser heute zum ersten Mal da ist. Dafür merkt sich dein Browser das Datum des letzten Besuchs.
            Daraus speichern wir Summen pro Tag, die sich keiner Person zuordnen lassen, in unserer Datenbank bei
            Supabase in Zürich. Bei der Übertragung erhält Supabase technisch deine IP-Adresse; in der Statistik steht sie nicht.</li>
          <li><strong>Statistik mit Konto:</strong> Bist du angemeldet und hast Statistik erlaubt, speichern wir zusätzlich zu deinem Konto,
            an welchen Tagen du Free Quiz genutzt hast und wie viele Seiten du an dem Tag aufgerufen hast. Ausserdem speichern wir
            Datum und Uhrzeit, wann du dich anmeldest oder Free Quiz angemeldet öffnest, wann du zuletzt aktiv warst und ob du dich
            abgemeldet hast. Dafür meldet dein Browser, solange du die Seite benutzt, etwa jede Minute, dass du noch da bist. Der Betreiber sieht das
            zusammen mit deinem Kontonamen und deiner E-Mail-Adresse, um zu verstehen, wie regelmässig Free Quiz genutzt wird. Er kann es auch pro Konto als Profil
            ansehen: deine Besuche der letzten 30 Tage, die Nutzungszeit pro Tag, die üblichen Uhrzeiten und seit wann es dein Konto gibt. Welche Seiten oder Sets du geöffnet
            hast, wird dabei nicht gespeichert. Die Uhrzeiten löschen wir nach 30 Tagen, die übrigen Angaben nach 90 Tagen, alles sofort, wenn du dein Konto löschst.
            Wählst du Statistik ab, kommen keine neuen dazu; frühere löschen wir auf Anfrage auch vorher.</li>
          <li><strong>Statistik ohne Konto (Gäste):</strong> Bist du nicht angemeldet und hast Statistik erlaubt, erzeugt dein Browser eine Zufallsnummer,
            sobald du zum ersten Mal ein Set öffnest, und speichert sie. Daran erkennen wir denselben Browser wieder. Der Betreiber sieht statt eines Namens eine laufende Nummer, zum Beispiel „Gast 17“, und dazu:
            wann du da warst (Datum und Uhrzeit, etwa auf die Minute genau), wie viele Seiten du pro Tag aufgerufen hast, aber nicht welche,
            den Gerätetyp und die ungefähre Region anhand der Zeitzone. Er kann das auch pro Gast als Profil ansehen. Deine IP-Adresse speichern wir dabei nicht.
            Meldest du dich an, verbinden wir die Nummer nicht mit deinem Konto. Die Angaben löschen wir nach 30 Tagen. Wählst du Statistik ab, löschen wir sie sofort,
            ohne Internetverbindung beim nächsten Besuch. Löschst du die Website-Daten in deinem Browser, bekommst du beim nächsten Mal eine neue Nummer.</li>
        </ul>
        <p>Free Quiz verwendet kein Marketing-Tracking, keine Werbung, kein Session-Replay und gibt keine Daten an Werbenetzwerke weiter.
          Deine Auswahl kannst du jederzeit unten über <strong>„Cookie-Einstellungen“</strong> ändern.</p>

        <h2>7. Altersgrenze</h2>
        <p>Free Quiz richtet sich an Personen ab 18 Jahren. Beim ersten Besuch fragen wir danach. Ein „Ja“ wird nur
          in deinem Browser gespeichert und nicht überprüft; ein „Nein“ wird nicht gespeichert.</p>

        ${apiAvailable ? `<h2>8. Konto</h2>
        <p>Ein Konto ist freiwillig. Ohne Konto bleiben deine Sets nur in deinem Browser.
          Wenn du ein Konto erstellst, speichern wir deine E-Mail-Adresse, deinen Namen, dein Passwort
          (nur verschlüsselt als Hash, nie im Klartext) sowie deine Sets, deinen Fortschritt und deine Einstellungen,
          damit du sie auf allen Geräten hast. Dafür nutzen wir <strong>Supabase</strong> (Supabase, Inc., USA);
          die Daten liegen in einem Rechenzentrum in <strong>Zürich (Schweiz)</strong>. Nach dem Anmelden liegt ein Anmelde-Schlüssel in deinem Browser. Beim Laden der Anmeldung wird die Programmbibliothek
          von Supabase über jsDelivr geladen (siehe Abschnitt 4). Du kannst dein Konto jederzeit im Konto-Menü löschen;
          dabei werden alle Daten im Konto endgültig entfernt.</p>
        <p><strong>Sperren und Löschen durch den Betreiber:</strong> Bei Missbrauch, zum Beispiel beleidigenden Inhalten in geteilten Sets, kann der Betreiber
          ein Konto sperren oder löschen. Dafür kann er ein Konto über die E-Mail-Adresse suchen und sieht Name, E-Mail-Adresse, seit wann es das Konto gibt und, solange du angemeldet bist, die zuletzt benutzte IP-Adresse,
          auch wenn du Statistik nicht erlaubt hast. Bei einer Sperre speichern wir den Grund und das Datum, bis sie aufgehoben oder das Konto gelöscht wird; den Grund zeigen wir dir in der App.
          Zusätzlich kann der Betreiber verhindern, dass vom selben Internetanschluss neue Konten erstellt werden. Dann speichern wir die IP-Adresse (bei IPv6 den vorderen Teil) und den Namen des Kontos
          höchstens 30 Tage, auch wenn das Konto vorher gelöscht wird. Solange so eine Sperre gilt, prüfen wir bei jeder Registrierung die IP-Adresse; andere IP-Adressen speichern wir dabei nicht.
          Deine Daten bleiben während der Sperre gespeichert. Auskunft oder Löschung kannst du auch dann verlangen, mit einem Ticket oder unter ${email}.</p>
        <p><strong>Mitteilungen und Tickets:</strong> Wenn du ein Ticket schreibst, speichern wir Thema, Nachrichten und Zeitpunkt zusammen mit deinem Konto, auch bei
          Mitteilungen, die wir dir schicken. Lesen können das nur du und der Betreiber, der dabei deinen Namen sieht und dein Profil öffnen kann. Erledigte Tickets werden nach 90 Tagen
          gelöscht, offene nach einem Jahr ohne neue Nachricht und alle sofort, wenn das Konto gelöscht wird.
          Meldest du ein geteiltes Set, speichern wir im Ticket auch den Link und wer das Set geteilt hat. Der Betreiber kann es sich dann ansehen.
          Diese Person erfährt nicht, wer sie gemeldet hat.</p>
        <p><strong>E-Mails:</strong> Für die Bestätigung deiner E-Mail-Adresse und für „Passwort vergessen“ schicken wir dir eine E-Mail.
          Den Versand übernimmt <strong>Resend</strong> (USA) über Server in Irland. Resend erhält dafür deine E-Mail-Adresse und den Inhalt
          der E-Mail und kann diese Angaben auch in den USA speichern. Ob du die E-Mail öffnest oder einen Link anklickst, lassen wir nicht messen.
          Werbung schicken wir dir nicht.</p>
        <p><strong>Login-Protokolle:</strong> Damit wir Missbrauch erkennen können, wird protokolliert, wann sich ein Konto registriert,
          an- oder abmeldet oder sein Passwort ändert, zusammen mit der E-Mail-Adresse und je nach Vorgang der IP-Adresse.
          Diese Einträge werden nach 30 Tagen automatisch gelöscht, auch wenn du dein Konto vorher löschst.
          Solange du angemeldet bist, speichert Supabase ausserdem die IP-Adresse und den Browser dieser Anmeldung.
          Wir nutzen diese Protokolle nur für die Sicherheit. Die Uhrzeiten in der Statistik (Abschnitt 6) erfassen wir getrennt davon
          und nur, wenn du Statistik erlaubt hast.</p>
        ${BACKEND.captchaKey ? `<p><strong>Bot-Schutz:</strong> Beim Anmelden, Registrieren, bei „Passwort vergessen“ und beim Löschen des Kontos prüft
          <strong>Cloudflare Turnstile</strong> (Cloudflare, Inc., USA), ob ein Mensch das Formular ausfüllt. Dabei erhält Cloudflare
          technische Angaben wie deine IP-Adresse und Angaben zu deinem Browser. Turnstile wird erst geladen, wenn du eines dieser Fenster öffnest.</p>` : ''}` : ''}

        <h2>${apiAvailable ? 9 : 8}. Deine Rechte</h2>
        <p>Nach dem Schweizer Datenschutzgesetz (DSG) kannst du Auskunft über deine Daten verlangen und ihre Berichtigung
          oder Löschung fordern. Melde dich dafür unter ${email}. Du kannst dich auch beim Eidgenössischen Datenschutz- und
          Öffentlichkeitsbeauftragten (EDÖB) beschweren.</p>
      </article>`;
  }

  // ---------- Konto: Anmelden, Registrieren, Synchronisieren (Supabase) ----------
  // Anmeldung und Datenbank laufen bei Supabase (Projekt „free-quiz“, Region Zürich).
  // Der „publishable key“ ist dafür gemacht, öffentlich in der App zu stehen;
  // was jemand lesen und schreiben darf, regeln die Zugriffsregeln in der Datenbank.

  const BACKEND = {
    url: 'https://tffskrgrfpaukykjwmfh.supabase.co',
    key: 'sb_publishable_jvTN-d2eg53kRwmiJLqfGA_YYNoF0ka',
    lib: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm',
    // Bot-Schutz (Cloudflare Turnstile): öffentlicher „Site Key“. Leer = aus.
    // Reihenfolge: zuerst hier eintragen und veröffentlichen, dann in Supabase einschalten.
    captchaKey: '0x4AAAAAAG-d7bQbjNgjCYkq',
  };

  const ACCOUNT_KEY = 'free-quiz:account';
  const accountBtn = document.getElementById('accountBtn');
  let sb = null; // Supabase-Client, wird beim Start geladen
  let syncTimer = null;
  let syncing = false;
  let syncAgain = false;
  let syncState = 'ok';

  function readAccount() {
    try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY)) || null; } catch (e) { return null; }
  }
  function writeAccount() {
    if (account) writeStore(ACCOUNT_KEY, JSON.stringify(account));
    else { try { localStorage.removeItem(ACCOUNT_KEY); } catch (e) { /* egal */ } }
  }

  // Fehlermeldungen von Supabase auf Deutsch
  function authMessage(err) {
    if (err && err.plain) return err.message; // schon fertig auf Deutsch, z. B. mit frei geschriebenem Grund
    const m = String((err && (err.code || err.message)) || '').toLowerCase();
    if (/signup_ip_blocked/.test(String((err && err.message) || ''))) return 'Von diesem Internetanschluss kann man im Moment kein neues Konto erstellen. Hast du schon ein Konto, kannst du dich normal anmelden.';
    if (m.includes('captcha_load')) return 'Der Bot-Schutz konnte nicht geladen werden. Prüfe deine Verbindung oder deinen Werbeblocker.';
    if (m.includes('captcha_rejected')) return `Cloudflare konnte nicht bestätigen, dass du ein Mensch bist (Code ${m.split(':')[1]}). Lade die Seite neu oder nimm einen anderen Browser.`;
    if (m.includes('captcha_failed')) return 'Der Server hat die Bot-Prüfung nicht angenommen. Versuch es nochmal. Klappt es weiterhin nicht, liegt es an uns und nicht an dir.';
    if (m.includes('captcha')) return 'Bitte bestätige zuerst, dass du kein Roboter bist, und versuch es nochmal.';
    if (m.includes('invalid_credentials') || m.includes('invalid login')) return 'E-Mail oder Passwort stimmt nicht.';
    if (m.includes('email_not_confirmed') || m.includes('not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse. Schau in dein Postfach (auch im Spam).';
    if (m.includes('user_already_exists') || m.includes('already registered')) return 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.';
    if (m.includes('weak_password') || m.includes('password should')) return 'Dieses Passwort ist zu schwach. Nimm mindestens 8 Zeichen, gemischt aus Buchstaben und Zahlen.';
    if (m.includes('rate') || m.includes('too many') || m.includes('over_email_send_rate_limit')) return 'Zu viele Versuche. Bitte warte ein paar Minuten.';
    if (m.includes('same_password')) return 'Das neue Passwort muss sich vom alten unterscheiden.';
    if (m.includes('email_address_invalid') || m.includes('invalid email')) return 'Bitte eine gültige E-Mail-Adresse eingeben.';
    if (m.includes('otp_expired') || m.includes('otp_disabled')) return 'Dieser Link ist abgelaufen oder wurde schon benutzt. Fordere unter „Passwort vergessen“ einen neuen an.';
    if (m.includes('fetch') || m.includes('network')) return 'Keine Verbindung zum Server.';
    return (err && err.message) || 'Etwas hat nicht geklappt.';
  }

  async function loadRemote() {
    const { data: row, error } = await sb.from('user_data').select('rev, sets, settings').maybeSingle();
    if (error) throw error;
    return row || { rev: 0, sets: [], settings: {} };
  }

  // Daten aus dem Konto übernehmen: zusammenführen (merge) oder das Konto gilt
  function adopt(remote, merge) {
    let remoteSets = remote.sets || [];
    if (merge) {
      // Sets, die schon im Konto waren und hier gelöscht wurden, nicht zurückholen
      const synced = new Set(account.syncedIds || []);
      const here = new Set(data.sets.map((s) => s.id));
      remoteSets = remoteSets.filter((s) => !(synced.has(s.id) && !here.has(s.id)));
    } else {
      account.syncedIds = remoteSets.map((s) => s.id);
    }
    data.sets = merge ? FQ.mergeSets(data.sets, remoteSets) : remoteSets;
    const mine = merge ? data.settings.subjects : [];
    const theirs = (remote.settings || {}).subjects;
    const colors = { ...(merge ? data.settings.subjectColors : {}), ...(remote.settings || {}).subjectColors };
    data.settings = { ...data.settings, ...(remote.settings || {}), subjectColors: colors };
    data.settings.subjects = FQ.subjectList([], [...(Array.isArray(theirs) ? theirs : []), ...(Array.isArray(mine) ? mine : [])]);
    account.rev = remote.rev || 0;
    Store.save(data);
    writeAccount();
  }

  // Nur Übersichtsseiten neu zeichnen, nie mitten in einer Lernrunde
  function rerenderIfSafe() {
    const view = location.hash.slice(1).split('/')[1] || '';
    if (view === '' || view === 'set' || view === 's') route();
  }

  function setSyncState(state) {
    syncState = state;
    accountBtn.dataset.sync = state;
    const el = document.getElementById('syncState');
    if (el) el.textContent = syncText();
  }
  const syncText = () => (account && account.blocked ? '🔒 Konto gesperrt' : {
    ok: '✓ Alles im Konto gespeichert',
    saving: 'Wird gespeichert …',
    offline: '⚠ Nicht gespeichert, keine Verbindung. Wird später nachgeholt.',
  }[syncState]);

  function syncSoon() {
    if (!account || !apiAvailable || account.blocked) return;
    account.dirty = true;
    writeAccount();
    setSyncState('saving');
    clearTimeout(syncTimer);
    syncTimer = setTimeout(pushNow, 700);
  }

  async function pushNow() {
    if (!account || !sb || account.blocked) return;
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    setSyncState('saving');
    try {
      for (let tries = 0; ; tries++) {
        const { data: r, error } = await sb.rpc('save_user_data', {
          base_rev: account.rev, new_sets: data.sets, new_settings: data.settings || {},
        });
        if (error) throw error;
        if (r.conflict && tries === 0) {
          // Ein anderes Gerät hat inzwischen gespeichert: zusammenführen und nochmal
          adopt(await loadRemote(), true);
          rerenderIfSafe();
          continue;
        }
        if (r.conflict) throw new Error('Konflikt');
        account.rev = r.rev;
        account.dirty = false;
        account.syncedIds = data.sets.map((s) => s.id);
        writeAccount();
        setSyncState('ok');
        break;
      }
    } catch (e) {
      if (account) { account.dirty = true; writeAccount(); }
      setSyncState('offline');
      if (isBlocked(e)) showBlocked();
    } finally {
      syncing = false;
      if (syncAgain && account) { syncAgain = false; syncSoon(); }
    }
  }
  window.addEventListener('online', () => { if (account && account.dirty) pushNow(); });

  function signedOut(message) {
    const wasBlocked = account && account.blocked;
    account = null;
    homeSubject = null;
    statsAdmin = false;
    setInbox(0);
    if (onStatsPage() || onInboxPage() || (wasBlocked && !onPrivacyPage())) location.hash = '#/';
    writeAccount();
    clearTimeout(syncTimer);
    updateAccountBtn();
    rerenderIfSafe();
    if (message) toast(message);
  }

  const userName = (u) => (u.user_metadata && u.user_metadata.name) || (u.email || '').split('@')[0];
  const initial = (u) => esc(((u && (u.name || u.email)) || '?').trim().charAt(0).toUpperCase());

  function updateAccountBtn() {
    accountBtn.hidden = !apiAvailable;
    if (!apiAvailable) return;
    if (account && account.user) {
      accountBtn.innerHTML = `<span class="avatar" aria-hidden="true">${initial(account.user)}</span>`;
      setInbox(inboxCount); // setzt auch die Beschriftung
      accountBtn.classList.add('signed-in');
      themeBtn.hidden = true; // steht angemeldet im Kontomenü
    } else {
      accountBtn.textContent = 'Anmelden';
      accountBtn.removeAttribute('aria-label');
      accountBtn.classList.remove('signed-in');
      themeBtn.hidden = false;
      delete accountBtn.dataset.sync;
    }
  }

  // Nach erfolgreichem Anmelden: Sets von diesem Gerät mit denen im Konto zusammenführen
  // Darf dieses Konto die Statistik sehen? Entscheidet die Datenbank, hier geht es nur um den Menüpunkt.
  let statsAdmin = false;
  const onStatsPage = () => location.hash.slice(1).split('/')[1] === 'statistik';
  const onInboxPage = () => location.hash.slice(1).split('/')[1] === 'mitteilungen';
  async function checkStatsAdmin() {
    try {
      const { data: yes } = await sb.rpc('is_stats_admin');
      statsAdmin = yes === true;
    } catch (e) { statsAdmin = false; }
    if (onStatsPage()) route();
  }

  // ---------- Gesperrtes Konto ----------

  const isBlocked = (e) => String((e && e.message) || '').includes('account_blocked');

  // Gesperrte bleiben angemeldet, sehen aber nur diese Seite, ihre Mitteilungen und den Datenschutz.
  // Die Sets auf dem Gerät und im Konto bleiben, wie sie sind.
  async function showBlocked(block) {
    if (!account) return;
    if (!block) {
      try { block = (await sb.rpc('my_block')).data; } catch (e) { /* dann ohne Grund */ }
      if (!account) return;
    }
    account.blocked = { reason: (block && block.reason) || '' };
    writeAccount();
    clearTimeout(syncTimer);
    updateAccountBtn();
    setSyncState('ok');
    if (!onInboxPage() && !onPrivacyPage()) route();
  }

  function renderBlocked() {
    document.title = 'Konto gesperrt · Free Quiz';
    app.innerHTML = `<section class="blocked-page">
      <div class="modal-icon" aria-hidden="true">🔒</div>
      <h1>Dein Konto ist gesperrt</h1>
      ${account.blocked.reason ? `<div class="block-note"><strong>Grund</strong><span>${esc(account.blocked.reason)}</span></div>` : ''}
      <p class="muted">Deine Sets im Konto sind noch da, du kommst aber im Moment nicht an sie heran.
        Hast du Fragen dazu, oder willst du deine Daten haben oder löschen lassen? Dann schreib ein Ticket. Die Antwort findest du unter „Mitteilungen“.</p>
      <div class="row-actions">
        <a class="btn primary" href="#/mitteilungen/neu">Ticket schreiben</a>
        <a class="btn" href="#/mitteilungen">Mitteilungen</a>
      </div>
    </section>`;
  }

  async function liftBlock() {
    delete account.blocked;
    writeAccount();
    try {
      await syncWithAccount();
      setSyncState(account && account.dirty ? 'offline' : 'ok');
    } catch (e) {
      if (isBlocked(e)) return showBlocked();
      setSyncState('offline');
    }
    if (!account || account.blocked) return;
    if (!onInboxPage() && !onPrivacyPage()) route();
    toast('Dein Konto ist nicht mehr gesperrt.');
  }

  // Stand auf diesem Gerät mit dem Konto abgleichen
  async function syncWithAccount() {
    const remote = await loadRemote();
    if (!account) return;
    if (account.dirty) {
      adopt(remote, true); // Ungespeicherte Änderungen von diesem Gerät nicht verlieren
      await pushNow();
    } else if (remote.rev !== account.rev) {
      adopt(remote, false); // Sonst gilt der Stand im Konto
    }
  }

  async function finishLogin(user, how) {
    account = { user: { id: user.id, email: user.email, name: userName(user) }, rev: 0, dirty: false };
    try {
      adopt(await loadRemote(), true);
    } catch (e) {
      if (!isBlocked(e)) { account = null; throw e; }
      account.dirty = true; // Sets von diesem Gerät nach dem Aufheben mit dem Konto zusammenführen
      await showBlocked();
      checkInbox();
      return;
    }
    await pushNow();
    trackSession('login');
    checkStatsAdmin();
    checkInbox();
    updateAccountBtn();
    setSyncState(syncState);
    if (onInboxPage()) route();
    rerenderIfSafe();
    resumeShare();
    const what = { register: 'Konto erstellt', confirmed: 'E-Mail bestätigt, du bist angemeldet', login: 'Angemeldet' }[how];
    toast(`${what}: ${account.user.name}. ${plural(data.sets.length, 'Set', 'Sets')} im Konto.`);
  }

  // Bot-Schutz in ein Formular einbauen. Gibt eine Funktion zurück, die auf die Bestätigung wartet,
  // und „reset“, weil jede Bestätigung nur einmal gilt. Ohne captchaKey passiert nichts.
  let turnstileLoading = null;
  function loadTurnstile() {
    if (!turnstileLoading) {
      turnstileLoading = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        el.onload = () => resolve(window.turnstile);
        el.onerror = () => { turnstileLoading = null; el.remove(); reject(new Error('captcha_load')); };
        document.head.appendChild(el);
      });
    }
    return turnstileLoading;
  }

  function mountCaptcha(form) {
    if (!BACKEND.captchaKey) return { token: async () => undefined, reset() {}, remove() {} };
    const box = document.createElement('div');
    box.className = 'captcha';
    form.querySelector('.form-error').before(box);
    let token = '';
    let loadFailed = false;
    let errorCode = '';     // letzter Fehler von Cloudflare; das Widget versucht es danach selbst nochmal
    let needsClick = false; // wartet auf das Häkchen
    let widget = null;
    let removed = false;
    const mount = () => loadTurnstile().then((ts) => {
      if (removed || widget !== null) return;
      loadFailed = false;
      widget = ts.render(box, {
        sitekey: BACKEND.captchaKey,
        language: 'de',
        size: 'flexible',
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        callback: (t) => { token = t; errorCode = ''; needsClick = false; },
        'expired-callback': () => { token = ''; },
        'before-interactive-callback': () => { needsClick = true; },
        'after-interactive-callback': () => { needsClick = false; },
        'error-callback': (code) => { token = ''; errorCode = String(code || 'unbekannt'); needsClick = false; return true; },
      });
    }).catch(() => { loadFailed = true; });
    mount();
    return {
      async token() {
        if (loadFailed) await mount(); // beim Laden offline gewesen: nochmal versuchen
        for (let i = 0; i < 50 && !token && !loadFailed && !needsClick; i++) await new Promise((r) => setTimeout(r, 200));
        if (token) return token;
        if (loadFailed) throw new Error('captcha_load');
        if (errorCode) throw new Error(`captcha_rejected:${errorCode}`);
        throw new Error('captcha_missing');
      },
      // Nur eine verbrauchte Bestätigung ersetzen, eine laufende Prüfung nicht abbrechen
      reset() { if (token && widget !== null) { token = ''; window.turnstile.reset(widget); } },
      remove() { removed = true; if (widget !== null) window.turnstile.remove(widget); },
    };
  }

  // Kleines Fenster mit Formular (Anmelden, neues Passwort, Konto löschen)
  function formModal(html, onSubmit, withCaptcha = false) {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = html;
    const form = back.querySelector('form');
    const errorEl = form.querySelector('.form-error');
    const captcha = withCaptcha ? mountCaptcha(form) : null;
    const previousFocus = document.activeElement;
    const close = () => {
      if (captcha) captcha.remove();
      back.classList.add('closing');
      setTimeout(() => back.remove(), reducedMotion() ? 0 : 180);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    };
    const showError = (msg) => { errorEl.textContent = msg; errorEl.hidden = !msg; };
    back.addEventListener('keydown', (e) => {
      e.stopPropagation(); // Tasten nicht an die Seite darunter weitergeben
      if (e.key === 'Escape') close();
    });
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    form.querySelectorAll('[data-close]').forEach((b) => { b.onclick = close; });
    form.querySelectorAll('.pw-toggle').forEach((b) => {
      b.onclick = () => {
        const input = b.parentElement.querySelector('input');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.textContent = show ? 'Verbergen' : 'Zeigen';
      };
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      showError('');
      btn.disabled = true;
      try {
        await onSubmit(form, close, captcha && captcha.token);
      } catch (err) {
        showError(authMessage(err));
        if (captcha) captcha.reset();
      } finally {
        btn.disabled = false;
      }
    });
    document.body.appendChild(back);
    return { back, form, close };
  }

  function openAuthDialog(mode = 'login', email = '') {
    const { form, close } = formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="authTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <span class="logo-mark" aria-hidden="true"></span>
        <h2 id="authTitle"></h2>
        <div class="auth-body">
          <div class="tabs auth-tabs" role="tablist" data-hide="reset">
            <button class="tab" type="button" role="tab" data-mode="login">Anmelden</button>
            <button class="tab" type="button" role="tab" data-mode="register">Registrieren</button>
          </div>
          <p class="muted small" data-only="reset">Gib deine E-Mail-Adresse ein. Du bekommst einen Link, mit dem du ein neues Passwort setzen kannst.</p>
          <label class="field" data-only="register"><span>Name</span>
            <input name="name" autocomplete="nickname" maxlength="40" placeholder="Wie sollen wir dich nennen?"></label>
          <label class="field"><span>E-Mail</span>
            <input name="email" type="email" autocomplete="email" required placeholder="name@beispiel.ch"></label>
          <label class="field" data-hide="reset"><span>Passwort</span>
            <span class="pw-wrap"><input name="password" type="password" minlength="8"><button class="pw-toggle" type="button">Zeigen</button></span>
            <small class="muted" data-only="register">Mindestens 8 Zeichen.</small></label>
          <p class="form-error" role="alert" hidden></p>
          <button class="btn primary wide" type="submit"></button>
          <p class="center auth-links">
            <button class="link-btn" type="button" data-go="reset" data-only="login">Passwort vergessen?</button>
            <button class="link-btn" type="button" data-go="login" data-only="reset">Zurück zum Anmelden</button>
          </p>
        </div>
        <div class="auth-done" hidden>
          <div class="done-icon" aria-hidden="true">✉</div>
          <p class="auth-done-text"></p>
          <button class="btn wide" type="button" data-close>Schliessen</button>
        </div>
      </form>`, async (f, _close, getCaptcha) => {
      const email = f.email.value.trim();
      const password = f.password.value;
      if (!email || !f.email.checkValidity()) throw new Error('Bitte eine gültige E-Mail-Adresse eingeben.');

      if (mode === 'reset') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl(), captchaToken: await getCaptcha() });
        if (error) throw error;
        return done(`Falls es ein Konto mit ${email} gibt, haben wir dir einen Link geschickt. Damit kannst du ein neues Passwort setzen. Schau auch im Spam nach.`);
      }

      if (password.length < 8) throw new Error(mode === 'register' ? 'Das Passwort muss mindestens 8 Zeichen lang sein.' : 'Bitte dein Passwort eingeben.');

      if (mode === 'register') {
        const { data: res, error } = await sb.auth.signUp({
          email, password,
          options: { data: { name: f.name.value.trim().slice(0, 40) || email.split('@')[0] }, emailRedirectTo: appUrl(), captchaToken: await getCaptcha() },
        });
        if (error) throw error;
        // Gibt es die E-Mail schon, meldet Supabase aus Sicherheitsgründen keinen Fehler,
        // sondern einen Benutzer ohne Identitäten.
        if (res.user && Array.isArray(res.user.identities) && res.user.identities.length === 0) {
          throw new Error('Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.');
        }
        if (!res.session) {
          return done(`Fast geschafft! Wir haben dir eine E-Mail an ${email} geschickt. Klicke auf den Link darin, um dein Konto zu bestätigen. Danach bist du automatisch angemeldet.`);
        }
        await finishLogin(res.user, 'register');
        return close();
      }

      const { data: res, error } = await sb.auth.signInWithPassword({ email, password, options: { captchaToken: await getCaptcha() } });
      if (error) throw error;
      await finishLogin(res.user, 'login');
      close();
    }, true);

    const done = (text) => {
      form.querySelector('.auth-body').hidden = true;
      form.querySelector('.auth-done').hidden = false;
      form.querySelector('.auth-done-text').textContent = text;
      form.querySelector('#authTitle').textContent = 'E-Mail unterwegs';
      form.querySelector('.auth-tabs').hidden = true;
    };

    const setMode = (m) => {
      mode = m;
      form.querySelector('#authTitle').textContent = { login: 'Willkommen zurück', register: 'Konto erstellen', reset: 'Passwort vergessen' }[m];
      form.querySelector('[type="submit"]').textContent = { login: 'Anmelden', register: 'Konto erstellen', reset: 'Link schicken' }[m];
      form.password.autocomplete = m === 'login' ? 'current-password' : 'new-password';
      form.querySelectorAll('[data-only]').forEach((el) => { el.hidden = el.dataset.only !== m; });
      form.querySelectorAll('[data-hide]').forEach((el) => { el.hidden = el.dataset.hide === m; });
      form.querySelectorAll('.auth-tabs .tab').forEach((t) => {
        const on = t.dataset.mode === m;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on);
      });
      form.querySelector('.form-error').hidden = true;
    };
    form.querySelectorAll('.auth-tabs .tab').forEach((t) => { t.onclick = () => setMode(t.dataset.mode); });
    form.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { setMode(b.dataset.go); form.email.focus(); }; });
    setMode(mode);
    form.email.value = email;
    (mode === 'register' ? form.name : email ? form.password : form.email).focus();
  }

  // Nach dem Klick auf den Link „Passwort zurücksetzen“
  // Mit token (Link aus der E-Mail): Der Link wird erst beim Speichern eingelöst. So geht er in jedem Browser,
  // und Öffnen allein (auch durch Virenscanner) verbraucht ihn nicht. Dafür nehmen wir einen eigenen Client,
  // damit ein schon angemeldetes Konto in diesem Browser unberührt bleibt.
  function openNewPasswordDialog(token) {
    let client = token ? null : sb;
    const { form } = formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="npTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <span class="logo-mark" aria-hidden="true"></span>
        <h2 id="npTitle">Neues Passwort</h2>
        <label class="field"><span>Neues Passwort</span>
          <span class="pw-wrap"><input name="password" type="password" autocomplete="new-password" minlength="8"><button class="pw-toggle" type="button">Zeigen</button></span>
          <small class="muted">Mindestens 8 Zeichen.</small></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Passwort speichern</button>
      </form>`, async (f, close) => {
      if (f.password.value.length < 8) throw new Error('Das Passwort muss mindestens 8 Zeichen lang sein.');
      if (!client) {
        const lib = await import(BACKEND.lib);
        const once = lib.createClient(BACKEND.url, BACKEND.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'free-quiz:reset' },
        });
        const { error: linkError } = await once.auth.verifyOtp({ token_hash: token, type: 'recovery' });
        if (linkError) throw linkError;
        client = once; // eingelöst: bei einem weiteren Versuch nur noch das Passwort speichern
      }
      const { data: res, error } = await client.auth.updateUser({ password: f.password.value });
      if (error) throw error;
      close();
      if (token) {
        client.auth.signOut({ scope: 'local' }).catch(() => {});
        toast(account ? 'Neues Passwort gespeichert.' : 'Neues Passwort gespeichert. Melde dich jetzt damit an.');
        if (!account) openAuthDialog('login', res.user.email);
        return;
      }
      if (!account) await finishLogin(res.user, 'login');
      toast('Neues Passwort gespeichert.');
    });
    if (gate.hidden) form.password.focus();
  }

  function openDeleteAccountDialog() {
    formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="delTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <div class="modal-icon" aria-hidden="true">🗑</div>
        <h2 id="delTitle">Konto löschen?</h2>
        <p class="muted">Dein Konto und alle Sets darin werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.
          Die Sets auf diesem Gerät bleiben erhalten.</p>
        <label class="field"><span>Zur Bestätigung dein Passwort</span>
          <span class="pw-wrap"><input name="password" type="password" autocomplete="current-password"><button class="pw-toggle" type="button">Zeigen</button></span></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn danger-solid" type="submit">Endgültig löschen</button>
        </div>
      </form>`, async (f, close, getCaptcha) => {
      if (!f.password.value) throw new Error('Bitte dein Passwort eingeben.');
      // Passwort prüfen, indem wir uns damit nochmal anmelden
      const check = await sb.auth.signInWithPassword({
        email: account.user.email, password: f.password.value, options: { captchaToken: await getCaptcha() },
      });
      if (check.error) throw check.error.code === 'invalid_credentials' ? new Error('Das Passwort stimmt nicht.') : check.error;
      const { error } = await sb.rpc('delete_my_account');
      if (error) throw error;
      await sb.auth.signOut({ scope: 'local' });
      close();
      signedOut('Dein Konto wurde gelöscht.');
    }, true).form.password.focus();
  }

  async function logout() {
    if (account.dirty) await pushNow();
    const blocked = !!(account && account.blocked);
    const ok = await confirmDialog({
      title: 'Abmelden?',
      text: blocked ? 'Die Sets auf diesem Gerät bleiben hier. Antworten auf deine Tickets siehst du, wenn du dich wieder anmeldest.' : account && account.dirty
        ? 'Achtung: Einige Änderungen konnten nicht im Konto gespeichert werden (keine Verbindung) und gehen verloren. Deine Sets werden von diesem Gerät entfernt.'
        : 'Deine Sets bleiben in deinem Konto gespeichert und werden von diesem Gerät entfernt. Nach dem Anmelden sind sie wieder da.',
      confirmLabel: 'Abmelden',
    });
    if (!ok || !account) return;
    // Abmeldezeit festhalten, aber das Abmelden nie länger als 1,5 Sekunden aufhalten
    await Promise.race([trackSession('logout'), new Promise((resolve) => setTimeout(resolve, 1500))]);
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* egal */ }
    if (!blocked) { data.sets = []; delete data.settings.subjects; delete data.settings.subjectColors; Store.save(data); }
    signedOut('Abgemeldet.');
    if (location.hash === '#/' || location.hash === '') route(); else location.hash = '#/';
  }

  function openAccountMenu() {
    const old = document.querySelector('.account-menu');
    if (old) { old.remove(); return; }
    const menu = document.createElement('div');
    menu.className = 'account-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <div class="am-head"><span class="avatar big" aria-hidden="true">${initial(account.user)}</span>
        <div><strong>${esc(account.user.name)}</strong><span class="muted small">${esc(account.user.email)}</span></div></div>
      <p class="am-sync muted small" id="syncState">${syncText()}</p>
      <div class="am-group">
        <button type="button" role="menuitem" data-act="theme"></button>
        <a role="menuitem" href="#/mitteilungen" data-act="inbox"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2.2 7 2.2 7H3.8S6 15 6 9.5zM10 20a2.2 2.2 0 0 0 4 0"/></svg>Mitteilungen<span class="news" id="menuNews" hidden></span></a>
        ${statsAdmin ? `<a role="menuitem" href="#/statistik" data-act="stats"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 20v-7M12 20V5M19 20v-10"/></svg>Statistik</a>` : ''}
      </div>
      <div class="am-group">
        <button type="button" role="menuitem" data-act="logout">Abmelden</button>
      </div>
      <div class="am-group">
        <a role="menuitem" href="#/datenschutz" data-act="privacy">Datenschutzerklärung</a>
        <button type="button" role="menuitem" data-act="cookies">Cookie-Einstellungen</button>
        <button type="button" role="menuitem" class="danger" data-act="delete">Konto löschen</button>
      </div>`;
    const themeItem = menu.querySelector('[data-act="theme"]');
    const drawThemeItem = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      themeItem.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${dark
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'
        : '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z"/>'}</svg>${dark ? 'Heller Modus' : 'Nachtmodus'}`;
    };
    drawThemeItem();
    document.body.appendChild(menu);
    const r = accountBtn.getBoundingClientRect();
    menu.style.top = `${r.bottom + 8}px`;
    menu.style.right = `${Math.max(8, document.documentElement.clientWidth - r.right)}px`;
    menu.style.maxHeight = `calc(100vh - ${r.bottom + 16}px)`;
    const closeMenu = () => {
      menu.remove();
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', onEsc, true);
    };
    const outside = (e) => { if (!menu.contains(e.target) && !accountBtn.contains(e.target)) closeMenu(); };
    const onEsc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); accountBtn.focus(); } };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onEsc, true);
    setInbox(inboxCount);
    menu.querySelector('[data-act="inbox"]').onclick = closeMenu;
    themeItem.onclick = () => { toggleTheme(); drawThemeItem(); };
    menu.querySelector('[data-act="privacy"]').onclick = closeMenu;
    if (statsAdmin) menu.querySelector('[data-act="stats"]').onclick = closeMenu;
    menu.querySelector('[data-act="cookies"]').onclick = () => { closeMenu(); document.getElementById('cookieBtn').click(); };
    menu.querySelector('[data-act="logout"]').onclick = () => { closeMenu(); logout(); };
    menu.querySelector('[data-act="delete"]').onclick = () => { closeMenu(); openDeleteAccountDialog(); };
    menu.querySelector('button').focus();
  }

  accountBtn.onclick = () => (account ? openAccountMenu() : openAuthDialog('login'));

  // Adresse der App ohne #… und ?…, für die Links in den E-Mails
  const appUrl = () => location.origin + location.pathname;

  async function initAccount() {
    if (!BACKEND.url || !BACKEND.key) return;
    apiAvailable = true;
    account = readAccount();
    updateAccountBtn();
    if (onPrivacyPage() || onInboxPage() || (account && account.blocked)) route(); // Abschnitt „Konto“ einblenden
    else if (!account) rerenderIfSafe(); // Hinweis „Melde dich an“ auf der Startseite

    let lib;
    try {
      lib = await import(BACKEND.lib);
    } catch (e) {
      // Offline: angemeldet bleiben, Änderungen werden später gespeichert
      backendFailed = true;
      if (onInboxPage()) route();
      rerenderIfSafe();
      if (account) setSyncState(account.dirty ? 'offline' : 'ok');
      return;
    }
    // PKCE: Links aus E-Mails kommen als ?code=… zurück, nicht im #, so bleibt das Seiten-Routing heil
    sb = lib.createClient(BACKEND.url, BACKEND.key, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'free-quiz:auth' },
    });

    const params = new URLSearchParams(location.search);
    const fromEmailLink = params.has('code');
    // Supabase meldet PASSWORD_RECOVERY zweimal und auch in anderen offenen Tabs: nur einmal und nur hier fragen
    let askPassword = fromEmailLink;
    sb.auth.onAuthStateChange((event, session) => {
      // Aus dem Rückruf heraus keine weiteren Supabase-Aufrufe direkt starten
      setTimeout(() => {
        if (event === 'PASSWORD_RECOVERY') {
          if (askPassword) openNewPasswordDialog();
          askPassword = false;
        } else if (event === 'SIGNED_OUT' && account) signedOut('Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.');
      }, 0);
    });

    // Link aus einer E-Mail geöffnet? Fehler anzeigen, Adresse aufräumen
    if (params.has('error_description')) {
      toast('Dieser Link ist abgelaufen oder wurde schon benutzt. Falls du deine E-Mail bestätigt hast, melde dich einfach an.');
      if (location.hash.startsWith('#error=')) history.replaceState(null, '', `${appUrl()}${location.search}#/`);
    }
    if (params.has('code') || params.has('error') || params.has('error_description')) {
      const { data: s } = await sb.auth.getSession(); // wartet, bis der Code eingelöst ist
      history.replaceState(null, '', appUrl() + location.hash);
      if (fromEmailLink && !s.session) toast('Deine E-Mail ist bestätigt. Melde dich jetzt an.');
    }

    const { data: { session } } = await sb.auth.getSession();
    startStats();
    if (session) checkStatsAdmin();
    else if (onStatsPage()) route();
    setInterval(checkInbox, 60000);
    document.addEventListener('visibilitychange', checkInbox);
    if (!session) {
      if (account) signedOut('Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.');
      return;
    }
    if (!account) {
      if (fromEmailLink) { try { await finishLogin(session.user, 'confirmed'); } catch (e) { setSyncState('offline'); } }
      return;
    }
    try {
      account.user = { id: session.user.id, email: session.user.email, name: userName(session.user) };
      trackSession('open');
      if (onInboxPage()) route();
      checkInbox();
      await syncWithAccount();
      if (account && account.blocked) {
        delete account.blocked;
        writeAccount();
        if (!onInboxPage() && !onPrivacyPage()) route();
      }
      updateAccountBtn();
      setSyncState(account && account.dirty ? 'offline' : 'ok');
      rerenderIfSafe();
    } catch (e) {
      if (isBlocked(e)) return showBlocked();
      updateAccountBtn();
      setSyncState('offline');
      if (location.hash.startsWith('#/s/')) route(); // sonst bliebe dort „Wird geladen …“ stehen
    }
  }

  // ---------- Mitteilungen und Tickets ----------

  let inboxCount = 0;
  function setInbox(n) {
    inboxCount = n;
    const text = n > 99 ? '99+' : String(n);
    if (n) accountBtn.dataset.news = text; else delete accountBtn.dataset.news;
    if (account && account.user) accountBtn.setAttribute('aria-label', `Konto von ${account.user.name}${n ? `, ${plural(n, 'neue Mitteilung', 'neue Mitteilungen')}` : ''}`);
    const el = document.getElementById('menuNews');
    if (el) { el.hidden = !n; el.textContent = text; }
  }

  // Jede Minute: Zahl an der Glocke und ob das Konto gesperrt oder wieder frei ist
  async function checkInbox() {
    if (!sb || !account || document.hidden) return;
    const { id } = account.user;
    let res;
    try { res = await sb.rpc('my_inbox'); } catch (e) { return; }
    if (res.error || !res.data || !account || account.user.id !== id) return;
    setInbox(res.data.unread);
    const { block } = res.data;
    if (block && (!account.blocked || account.blocked.reason !== block.reason)) showBlocked(block);
    else if (!block && account.blocked) liftBlock();
  }

  const TICKET_FIELDS = `
    <label class="field"><span>Thema</span><input name="topic" type="text" maxlength="100" autocomplete="off"></label>
    <label class="field"><span>Nachricht</span><textarea name="message" rows="5" maxlength="1000"></textarea></label>`;

  function ticketInput(f) {
    const topic = f.topic.value.trim();
    const message = f.message.value.trim();
    if (topic.length < 3) throw new Error('Bitte ein Thema mit mindestens 3 Zeichen eingeben.');
    if (!message) throw new Error('Bitte eine Nachricht eingeben.');
    return { topic, message };
  }

  function ticketError(error) {
    const m = String(error.message || '');
    const known = {
      ticket_limit: 'Du hast schon 3 offene Tickets. Schreib in einem davon weiter oder markiere eines als erledigt.',
      message_limit: 'Du hast in der letzten Stunde sehr viel geschrieben. Bitte warte etwas.',
      report_limit: 'Du hast schon 5 offene Meldungen. Warte bitte, bis sie bearbeitet sind.',
      already_reported: 'Du hast dieses Set schon gemeldet. Die Antwort kommt unter „Mitteilungen“.',
      share_missing: 'Dieses Set wird nicht mehr geteilt.',
      own_share: 'Das ist dein eigenes Set.',
      account_blocked: 'Dein Konto ist gesperrt.',
      ticket_closed: 'Dieses Ticket ist schon erledigt.',
      ticket_missing: 'Dieses Ticket gibt es nicht mehr.',
      admin_no_ticket: 'Als Betreiber bekommst du die Tickets selbst. Eine Mitteilung schickst du über das Profil einer Person.',
      admin_protected: 'An Betreiber-Konten kannst du keine Mitteilung schicken.',
      account_missing: 'Dieses Konto gibt es nicht mehr.',
    };
    const key = Object.keys(known).find((k) => m.includes(k));
    return key ? Object.assign(new Error(known[key]), { plain: true }) : error;
  }

  const ticketTime = (t) => new Date(t).toLocaleString('de-CH', { ...ZURICH, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  // Offene Seite alle 30 Sekunden nachladen, solange der Tab sichtbar ist
  function keepFresh(load) {
    const tick = () => { if (!document.hidden) load(); };
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    cleanup.push(() => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); });
    load();
  }

  function renderInbox(id) {
    const back = id ? '<a class="back" href="#/mitteilungen">‹ Mitteilungen</a>'
      : `<a class="back" href="#/">‹ ${account && account.blocked ? 'Zurück' : 'Alle Sets'}</a>`;
    const page = (html) => { app.innerHTML = back + html; };
    document.title = 'Mitteilungen · Free Quiz';
    if (!account) return page('<h1>Mitteilungen</h1><p class="muted">Melde dich an, um deine Mitteilungen zu sehen.</p>');
    if (!sb) return page(`<h1>Mitteilungen</h1><p class="muted">${backendFailed ? 'Keine Verbindung zum Server. Lade die Seite neu.' : 'Wird geladen …'}</p>`);
    if (id === 'neu') return renderNewTicket(page);
    if (id) return renderTicket(Number(id) || 0, page);

    page('<h1>Mitteilungen</h1><div id="inbox"><p class="muted">Wird geladen …</p></div>');
    const box = $('#inbox');
    let shown = '';
    keepFresh(async () => {
      let res;
      try { res = await sb.rpc('ticket_list'); } catch (e) { res = { error: e }; }
      if (!box.isConnected) return;
      if (res.error) { if (!shown) box.innerHTML = '<p class="muted">Die Mitteilungen konnten nicht geladen werden. Neuer Versuch in 30 Sekunden.</p>'; return; }
      const next = JSON.stringify(res.data);
      if (next === shown) return;
      shown = next;
      const { admin, tickets } = res.data;
      setInbox(tickets.filter((t) => t.unread).length);
      const list = (rows) => `<ul class="tickets">${rows.map((t) => `<li><a class="${t.unread ? 'unread' : ''}" href="#/mitteilungen/${Number(t.id)}">
        <strong>${esc(t.subject)}</strong>${t.unread ? '<span class="pill news-pill">neu</span>' : ''}
        <span class="muted small">${admin ? `${t.by_admin ? 'an' : 'von'} ${esc(t.name)} · ` : t.by_admin ? 'von Free Quiz · ' : ''}${ticketTime(t.updated)}</span></a></li>`).join('')}</ul>`;
      const open = tickets.filter((t) => !t.closed);
      const closed = tickets.filter((t) => t.closed);
      box.innerHTML = `
        ${admin ? '' : '<p class="muted">Hast du eine Frage oder ein Problem? Schreib ein Ticket. Die Antwort kommt hier an.</p><p><a class="btn primary" href="#/mitteilungen/neu">+ Neues Ticket</a></p>'}
        ${open.length ? list(open) : `<p class="muted">${admin ? 'Keine neuen Mitteilungen.' : 'Keine offenen Mitteilungen.'}</p>`}
        ${closed.length ? `<h2>Erledigt</h2>${list(closed)}<p class="muted small">Erledigtes wird nach 90 Tagen gelöscht.</p>` : ''}`;
    });
  }

  function renderNewTicket(page) {
    page(`<h1>Neues Ticket</h1>
      <form id="ticketForm" class="ticket-form" novalidate>${TICKET_FIELDS}
        <p class="muted small">Nur der Betreiber von Free Quiz liest das. Schreib keine Passwörter hinein.</p>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions"><button class="btn primary" type="submit">Senden</button></div>
      </form>`);
    wireTicketForm($('#ticketForm'), async (f) => {
      const { data: id, error } = await sb.rpc('ticket_new', ticketInput(f));
      if (error) throw ticketError(error);
      if (!f.isConnected) return;
      history.replaceState(null, '', `#/mitteilungen/${id}`);
      route();
      toast('Ticket geschickt. Die Antwort kommt unter „Mitteilungen“.');
    });
    $('#ticketForm').topic.focus();
  }

  function wireTicketForm(form, send) {
    const errorEl = form.querySelector('.form-error');
    const btn = form.querySelector('[type="submit"]');
    form.onsubmit = async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      btn.disabled = true;
      try { await send(form); } catch (err) { errorEl.textContent = authMessage(err); errorEl.hidden = false; }
      btn.disabled = false;
    };
  }

  // Bei einer Meldung sieht der Betreiber, um welches Set es geht und wer es geteilt hat
  function reportBox(s) {
    return `<div class="report-box">
      <p>Geteilt von ${s.owner ? `<a href="#/statistik/${esc(s.owner)}">${esc(s.name)}</a>${s.blocked ? ' <span class="pill news-pill">gesperrt</span>' : ''}` : 'einem gelöschten Konto'}</p>
      ${s.active && !s.blocked ? `<a class="btn" href="#/s/${esc(s.link)}">Set ansehen</a>`
    : `<p class="muted small">${s.blocked ? 'Das Set lässt sich nicht ansehen, solange das Konto gesperrt ist.' : 'Das Set wird nicht mehr geteilt.'}</p>`}
    </div>`;
  }

  function renderTicket(id, page) {
    page('<h1 id="ticketTitle">Ticket</h1><div id="ticketHead"></div><ol id="ticketMessages" class="messages"><li class="muted">Wird geladen …</li></ol><div id="ticketEnd"></div>');
    const box = $('#ticketMessages');
    const end = $('#ticketEnd');
    let shown = '';
    let endFor = null; // Eingabefeld nur neu zeichnen, wenn sich der Zustand ändert: sonst ginge Getipptes verloren
    const load = async () => {
      let res;
      try { res = await sb.rpc('ticket_read', { ticket: id }); } catch (e) { res = { error: e }; }
      if (!box.isConnected) return;
      if (res.error) {
        const gone = String(res.error.message || '').includes('ticket_missing');
        if (gone) { end.innerHTML = ''; endFor = null; }
        if (gone || !shown) box.innerHTML = `<li class="muted">${gone ? 'Dieses Ticket gibt es nicht mehr.' : 'Das Ticket konnte nicht geladen werden. Neuer Versuch in 30 Sekunden.'}</li>`;
        return;
      }
      const t = res.data;
      const next = JSON.stringify(t);
      if (next === shown) return;
      shown = next;
      document.title = `${t.subject} · Free Quiz`;
      $('#ticketTitle').textContent = t.subject;
      if (t.admin) statsNames.set(t.user, t.name);
      if (t.share && t.share.owner) statsNames.set(t.share.owner, t.share.name);
      $('#ticketHead').innerHTML = t.admin ? `<p class="ticket-user">${t.by_admin ? 'An' : t.share ? 'Gemeldet von' : 'Von'} <a href="#/statistik/${esc(t.user)}">${esc(t.name)}</a>${t.blocked ? ' <span class="pill news-pill">gesperrt</span>' : ''}</p>${t.share ? reportBox(t.share) : ''}` : '';
      box.innerHTML = t.messages.map((m) => `<li class="${m.admin === t.admin ? 'mine' : ''}">
        <span class="muted small">${m.admin === t.admin ? 'Du' : m.admin ? 'Free Quiz' : esc(t.name)} · ${ticketTime(m.at)}</span><p>${esc(m.body)}</p></li>`).join('');
      checkInbox();
      if (endFor !== t.closed) { endFor = t.closed; drawEnd(t); }
    };
    const setDone = async (done) => {
      let error;
      try { ({ error } = await sb.rpc('ticket_close', { ticket: id, done })); } catch (e) { error = e; }
      if (error) toast(authMessage(ticketError(error)), true);
      load();
    };
    const drawEnd = (t) => {
      if (t.closed) {
        end.innerHTML = `<p class="muted">Dieses Ticket ist erledigt und wird nach 90 Tagen gelöscht.</p>${t.admin ? '<button class="btn" type="button">Wieder öffnen</button>' : ''}`;
        const again = end.querySelector('button');
        if (again) again.onclick = () => setDone(false);
        return;
      }
      end.innerHTML = `<form class="ticket-form" novalidate>
        <label class="field"><span>Antwort</span><textarea name="message" rows="4" maxlength="1000"></textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions"><button class="btn primary" type="submit">Senden</button><button class="btn" type="button">Als erledigt markieren</button></div>
      </form>`;
      const form = end.querySelector('form');
      wireTicketForm(form, async (f) => {
        const message = f.message.value.trim();
        if (!message) throw new Error('Bitte eine Nachricht eingeben.');
        const { error } = await sb.rpc('ticket_reply', { ticket: id, message });
        if (error) throw ticketError(error);
        f.message.value = '';
        await load();
      });
      form.querySelector('[type="button"]').onclick = () => setDone(true);
    };
    keepFresh(load);
  }

  // ---------- Statistik-Seite ----------

  let statsDays = 7;
  let statsWho = 'all'; // 'all' | 'accounts' | 'guests'
  const statsNames = new Map(); // Konto-ID → Name, damit das Profil den Namen sofort zeigt
  let statsAllSessions = false; // alle Besuche zeigen statt nur der neuesten
  let statsAllGuests = false;   // ebenso die Liste der Gäste
  const STATS_REFRESH = 30000; // offene Seite alle 30 Sekunden aktualisieren
  const STATS_LABELS = {
    page: { home: 'Startseite', new: 'Neues Set', set: 'Set-Übersicht', edit: 'Set bearbeiten', cards: 'Karteikarten', learn: 'Lernen', choice: 'Multiple Choice', privacy: 'Datenschutz' },
    device: { mobile: 'Handy', tablet: 'Tablet', desktop: 'Computer' },
    region: { CH: 'Schweiz', DE: 'Deutschland', AT: 'Österreich', LI: 'Liechtenstein', europe: 'Übriges Europa', other: 'Rest der Welt' },
  };

  // accountId: Konto-ID oder „gast-17“
  async function renderStats(accountId) {
    document.title = 'Statistik · Free Quiz';
    const guest = /^gast-(\d{1,15})$/.exec(accountId || '');
    const head = accountId ? `<a class="back" href="#/statistik">‹ Statistik</a><h1>${esc(guest ? `Gast ${guest[1]}` : statsNames.get(accountId) || 'Profil')}</h1>` : '<a class="back" href="#/">‹ Alle Sets</a><h1>Statistik</h1>';
    statsAllSessions = false;
    statsAllGuests = false;
    if (!statsAdmin) {
      app.innerHTML = `${head}<p class="muted">${account && !statsReady ? 'Wird geladen …' : 'Diese Seite ist nur für den Betreiber von Free Quiz. Melde dich mit dem richtigen Konto an.'}</p>`;
      return;
    }
    app.innerHTML = `${head}
      ${accountId ? '' : `<div class="stats-filters">
        <div class="seg" role="group" aria-label="Zeitraum">
          ${[1, 7, 30, 90].map((d) => `<button type="button" data-days="${d}" aria-pressed="${d === statsDays}">${plural(d, 'Tag', 'Tage')}</button>`).join('')}
        </div>
        <div class="seg" role="group" aria-label="Wen anzeigen">
          ${[['all', 'Alle'], ['accounts', 'Angemeldete'], ['guests', 'Gäste']].map(([k, t]) => `<button type="button" data-who="${k}" aria-pressed="${k === statsWho}">${t}</button>`).join('')}
        </div>
      </div>`}
      <p id="statsTime" class="muted small"></p>
      <div id="statsBody"><p class="muted">Wird geladen …</p></div>
      ${accountId ? '' : `<section class="stat-box">
        <h2>Konto suchen</h2>
        <form id="findAccount" class="find-account" novalidate>
          <input name="email" type="email" autocomplete="off" aria-label="E-Mail-Adresse des Kontos" placeholder="E-Mail-Adresse des Kontos">
          <button class="btn" type="submit">Suchen</button>
        </form>
        <p class="muted small" role="status">Findet auch Konten, die keine Statistik erlaubt haben. Dort kannst du sie sperren oder löschen.</p>
      </section>`}`;
    const find = $('#findAccount');
    if (find) find.onsubmit = async (e) => {
      e.preventDefault();
      const note = find.nextElementSibling;
      const email = find.email.value.trim();
      if (!email) return;
      note.textContent = 'Wird gesucht …';
      let res;
      try { res = await sb.rpc('admin_find_account', { email }); } catch (err) { res = { error: err }; }
      if (!find.isConnected) return;
      if (res.data) location.hash = `#/statistik/${res.data}`;
      else note.textContent = res.error ? 'Die Suche hat nicht geklappt. Versuch es nochmal.' : 'Mit dieser E-Mail-Adresse gibt es kein Konto.';
    };
    const body = $('#statsBody');
    const time = $('#statsTime');
    let shown = ''; // zuletzt gezeichnete Zahlen
    let current = null;
    let loadedAt = 0;
    let busy = false;
    const load = async () => {
      const wanted = statsDays;
      let st = null;
      busy = true;
      try {
        const [res, extra, ips] = await Promise.all(guest ? [sb.rpc('get_guest_stats', { guest: Number(guest[1]) }), { data: true }] : accountId
          ? [sb.rpc('get_account_stats', { account: accountId }), sb.rpc('admin_account', { account: accountId })]
          : [sb.rpc('get_stats', { days: wanted }), sb.rpc('admin_blocked_accounts'), sb.rpc('admin_ip_blocks')]);
        if (!res.error && !extra.error && !(ips && ips.error)) {
          if (!accountId) st = { ...res.data, blocked: extra.data, ips: ips.data };
          else if (guest) st = res.data ? { stats: res.data } : 'none';
          else st = extra.data ? { stats: res.data, info: extra.data } : 'none';
        }
      } catch (e) { /* wie ein Fehler vom Server */ }
      if (!body.isConnected || wanted !== statsDays) return; // inzwischen weitergeklickt
      busy = false;
      loadedAt = Date.now();
      if (!st) {
        // Alte Zahlen stehen lassen, falls schon welche da sind
        if (shown) time.textContent = 'Aktualisieren hat nicht geklappt. Neuer Versuch in 30 Sekunden.';
        else body.innerHTML = '<p class="muted">Die Zahlen konnten nicht geladen werden. Neuer Versuch in 30 Sekunden.</p>';
        return;
      }
      time.textContent = `Stand ${new Date().toLocaleTimeString('de-CH')} · aktualisiert sich alle 30 Sekunden`;
      if (st === 'none') {
        shown = '';
        body.innerHTML = `<p class="muted">${guest ? 'Diesen Gast gibt es nicht mehr. Er war 30 Tage nicht da oder hat Statistik abgewählt.' : 'Dieses Konto gibt es nicht. Vielleicht wurde es gelöscht.'}</p>`;
        return;
      }
      const next = JSON.stringify(st);
      if (next === shown) return; // nichts Neues: nicht neu zeichnen
      const again = shown !== ''; // nur beim Aktualisieren an derselben Stelle bleiben
      shown = next;
      current = st;
      draw(again);
    };
    const draw = (stay) => {
      const open = !!body.querySelector('details[open]');
      const scroll = window.scrollY;
      if (accountId) drawProfile(body, current.stats, guest ? null : { ...current.info, id: accountId }, load); else drawStats(body, current);
      if (open) body.querySelector('details').open = true;
      if (stay) window.scrollTo(0, scroll);
    };
    // Nur solange der Tab sichtbar ist; beim Zurückkommen gleich nachholen
    const refresh = () => { if (!document.hidden && !busy && Date.now() - loadedAt >= STATS_REFRESH - 500) load(); };
    const timer = setInterval(refresh, STATS_REFRESH);
    document.addEventListener('visibilitychange', refresh);
    cleanup.push(() => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); });
    app.querySelectorAll('[data-days]').forEach((b) => {
      b.onclick = () => {
        statsDays = Number(b.dataset.days);
        app.querySelectorAll('[data-days]').forEach((x) => x.setAttribute('aria-pressed', x === b));
        load();
      };
    });
    app.querySelectorAll('[data-who]').forEach((b) => {
      b.onclick = () => {
        statsWho = b.dataset.who;
        statsAllSessions = false;
        statsAllGuests = false;
        app.querySelectorAll('[data-who]').forEach((x) => x.setAttribute('aria-pressed', x === b));
        if (current) draw(true); // die Zahlen sind schon da
      };
    });
    load();
  }

  // Besuche angemeldeter Konten, nach Tag gruppiert, immer in Schweizer Zeit
  const ZURICH = { timeZone: 'Europe/Zurich' };
  const SESSIONS_SHOWN = 20;
  const GUESTS_SHOWN = 20;
  const statsNum = (n) => Number(n).toLocaleString('de-CH');
  const statsDate = (iso, opts) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-CH', opts);
  const statsShort = (iso) => statsDate(iso, { day: 'numeric', month: 'short' });
  const profileLink = (a) => (a.id ? `<a href="#/statistik/${esc(a.id)}">${esc(a.name)}</a>` : esc(a.name));

  // withName: Spalte mit Namen, auf der Profilseite unnötig
  function sessionTable(sessions, withName) {
    if (!sessions.length) return '<p class="muted small">In diesem Zeitraum gibt es keine Einträge.</p>';
    const clock = (t) => new Date(t).toLocaleTimeString('de-CH', { ...ZURICH, hour: '2-digit', minute: '2-digit' });
    const dayOf = (t) => new Date(t).toLocaleDateString('de-CH', { ...ZURICH, weekday: 'short', day: 'numeric', month: 'long' });
    const list = statsAllSessions ? sessions : sessions.slice(0, SESSIONS_SHOWN);
    const rows = list.map((s, i) => {
      const day = dayOf(s.start);
      const head = i === 0 || dayOf(list[i - 1].start) !== day ? `<tr class="day"><th colspan="${withName ? 4 : 3}" scope="rowgroup">${day}</th></tr>` : '';
      const end = s.online ? '<strong class="online">jetzt da</strong>'
        : `${clock(s.end)}${dayOf(s.end) !== day ? ' (Folgetag)' : ''}<small>${s.out ? 'abgemeldet' : 'zuletzt aktiv'}</small>`;
      return `${head}<tr>${withName ? `<td>${profileLink(s)}</td>` : ''}<td>${clock(s.start)}<small>${s.via === 'login' ? 'angemeldet' : 'geöffnet'}</small></td>
        <td>${end}</td><td>${FQ.durationText(new Date(s.end) - new Date(s.start))}</td></tr>`;
    }).join('');
    return `<div class="stat-table sessions"><table>
      <thead><tr>${withName ? '<th>Name</th>' : ''}<th>Von</th><th>Bis</th><th>Dauer</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      ${list.length < sessions.length ? `<button class="btn" type="button" data-more>Alle ${sessions.length} anzeigen</button>` : ''}
      <p class="muted small">„Abgemeldet“ steht nur da, wenn jemand auf „Abmelden“ geklickt hat. Sonst siehst du, wann die Person zuletzt aktiv war,
        auf etwa eine Minute genau. Nach 30 Minuten Pause beginnt ein neuer Eintrag. Einträge werden nach 30 Tagen gelöscht.</p>`;
  }

  // Säulendiagramm. items: [{ value, title, lines }], labels: Beschriftung unter der Achse, each: eine pro Säule
  function columnChart(items, { labels, each = false, minMax = 5 }) {
    const peak = Math.max(...items.map((d) => d.value));
    const max = Math.max(minMax, FQ.niceMax(peak)); // sonst sieht schon ein sehr kleiner Wert nach viel aus
    const ticks = max % 2 === 0 ? [max, max / 2, 0] : [max, 0];
    const peakAt = items.map((d) => d.value).lastIndexOf(peak); // bei gleich hohen Säulen nur eine beschriften
    const labelled = (d, i) => d.value > 0 && (each || i === peakAt);
    return `<div class="vchart">
      <div class="vc-axis" aria-hidden="true">${ticks.map((t) => `<span style="bottom:${(t / max) * 100}%">${statsNum(t)}</span>`).join('')}</div>
      <div class="vc-plot">
        ${ticks.map((t) => `<i class="vc-line" style="bottom:${(t / max) * 100}%"></i>`).join('')}
        <div class="vc-cols">${items.map((d, i) => `<div class="vc-slot" data-i="${i}"><span style="height:${(d.value / max) * 100}%">${labelled(d, i) ? `<b>${statsNum(d.value)}</b>` : ''}</span></div>`).join('')}</div>
        <div class="vc-tip" hidden></div>
      </div>
      <div class="vc-dates${each ? ' each' : ''}" aria-hidden="true">${labels.map((l) => `<span>${l}</span>`).join('')}</div>
    </div>`;
  }

  // Hinweis beim Überfahren oder Antippen einer Säule
  function wireChart(chart, items) {
    const cols = chart.querySelector('.vc-cols');
    const tip = chart.querySelector('.vc-tip');
    const show = (e) => {
      const slot = e.target.closest('.vc-slot');
      cols.querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
      tip.hidden = !slot;
      if (!slot) return;
      slot.classList.add('on');
      const d = items[Number(slot.dataset.i)];
      tip.innerHTML = `<strong>${d.title}</strong>${d.lines.map((l) => `<span>${l}</span>`).join('')}`;
      const x = slot.offsetLeft + slot.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(x, tip.offsetWidth / 2), cols.offsetWidth - tip.offsetWidth / 2)}px`;
    };
    cols.addEventListener('pointerover', show);
    cols.addEventListener('pointerdown', show);
    cols.addEventListener('pointerleave', () => { tip.hidden = true; cols.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); });
  }
  const threeLabels = (days) => [0, Math.floor((days.length - 1) / 2), days.length - 1].map((i) => statsShort(days[i].day));
  const longDay = (iso) => statsDate(iso, { weekday: 'short', day: 'numeric', month: 'long' });

  // Profil eines Kontos: nur Angaben, die mit Zustimmung zur Statistik erfasst wurden
  // Datenbank-Meldungen beim Sperren und Löschen auf Deutsch
  function adminError(error) {
    const m = String(error.message || '');
    if (m.includes('admin_protected')) return new Error('Betreiber-Konten können nicht gesperrt oder gelöscht werden.');
    if (m.includes('account_missing')) return new Error('Dieses Konto gibt es nicht mehr.');
    if (m.includes('email_mismatch')) return new Error('Die E-Mail-Adresse stimmt nicht mit diesem Konto überein.');
    if (m.includes('no_ip')) return new Error('Die IP ist nicht bekannt, weil die Person gerade nirgends angemeldet ist. Entferne das Häkchen und sperre nur das Konto.');
    if (m.includes('bad_reason')) return new Error('Bitte einen Grund mit 3 bis 300 Zeichen eingeben.');
    return error;
  }

  const longDate = (t) => new Date(t).toLocaleDateString('de-CH', { ...ZURICH, day: 'numeric', month: 'long', year: 'numeric' });

  function openBlockDialog(info, done) {
    const { form } = formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="banTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <div class="modal-icon" aria-hidden="true">🔒</div>
        <h2 id="banTitle">${info.block ? 'Sperre ändern' : `${esc(info.name)} sperren?`}</h2>
        ${info.block ? '' : `<p class="muted">Die Person kommt nicht mehr an ihr Konto, und ihre geteilten Links gehen nicht mehr.
          Ihre Daten bleiben erhalten. Du kannst die Sperre jederzeit aufheben.</p>`}
        <label class="field"><span>Grund</span>
          <textarea name="reason" rows="3" maxlength="300" placeholder="z. B. Beleidigende Inhalte in geteilten Sets">${esc(info.block ? info.block.reason : '')}</textarea>
          <small class="muted">Die Person sieht diesen Text.</small></label>
        <label class="check-row"><input type="checkbox" name="blockIp" ${info.ip_block ? 'checked' : ''} ${info.ip || info.ip_block ? '' : 'disabled'}>
          <span>Auch neue Konten von dieser IP verhindern
            <small class="muted">${info.ip || info.ip_block ? `IP ${esc(info.ip_block ? info.ip_block.ip : info.ip)}, ${info.ip_block ? `gesperrt bis ${longDate(info.ip_block.until)}` : 'gilt 30 Tage'}. Trifft alle am selben Anschluss, zum Beispiel im Schul-WLAN. Wer schon ein Konto hat, kann sich weiter anmelden.`
    : 'Die IP ist nicht bekannt, weil die Person gerade nirgends angemeldet ist.'}</small></span></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn ${info.block ? 'primary' : 'danger-solid'}" type="submit">${info.block ? 'Speichern' : 'Sperren'}</button>
        </div>
      </form>`, async (f, close) => {
      const reason = f.reason.value.trim();
      if (reason.length < 3) throw new Error('Bitte einen Grund eingeben.');
      const { error } = await sb.rpc('admin_block_account', { account: info.id, reason, block_ip: f.blockIp.checked });
      if (error) throw adminError(error);
      close();
      toast(info.block ? 'Sperre gespeichert.' : `${info.name} ist gesperrt.`);
      done();
    });
    form.reason.focus();
  }

  function openMessageDialog(info) {
    formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="msgTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <h2 id="msgTitle">Mitteilung an ${esc(info.name)}</h2>
        ${TICKET_FIELDS}
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn primary" type="submit">Senden</button>
        </div>
      </form>`, async (f, close) => {
      const { error } = await sb.rpc('admin_send_message', { account: info.id, ...ticketInput(f) });
      if (error) throw ticketError(error);
      close();
      toast(`Mitteilung an ${info.name} geschickt.`);
    }).form.topic.focus();
  }

  function openAdminDeleteDialog(info) {
    const { form } = formModal(`
      <form class="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="admDelTitle" novalidate>
        <button class="modal-x" type="button" data-close aria-label="Schliessen">×</button>
        <div class="modal-icon" aria-hidden="true">🗑</div>
        <h2 id="admDelTitle">${esc(info.name)} löschen?</h2>
        <p class="muted">Das Konto, alle Sets darin, geteilte Links, Tickets und die Statistik dazu werden endgültig gelöscht.
          Das lässt sich nicht rückgängig machen. Mit derselben E-Mail-Adresse kann man sich danach neu registrieren.</p>
        <label class="field"><span>Zur Bestätigung die E-Mail-Adresse eintippen</span>
          <input name="email" type="email" autocomplete="off" placeholder="${esc(info.email)}"></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="row-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" data-close>Abbrechen</button>
          <button class="btn danger-solid" type="submit">Endgültig löschen</button>
        </div>
      </form>`, async (f, close) => {
      if (f.email.value.trim().toLowerCase() !== info.email.toLowerCase()) throw new Error('Die E-Mail-Adresse stimmt nicht mit diesem Konto überein.');
      const { error } = await sb.rpc('admin_delete_account', { account: info.id, email: f.email.value.trim() });
      if (error) throw adminError(error);
      close();
      statsNames.delete(info.id);
      toast(`${info.name} wurde gelöscht.`);
      if (location.hash === `#/statistik/${info.id}`) location.hash = '#/statistik';
    });
    form.email.focus();
  }

  // Sperren und Löschen auf der Profilseite
  function accountTools(info) {
    const ip = `<p class="muted">${info.ip ? `IP-Adresse: <strong class="ip">${esc(info.ip)}</strong>${info.ip_others ? ` · auch bei ${plural(info.ip_others, 'anderen Konto', 'anderen Konten')}` : ''}`
      : 'IP-Adresse: nicht bekannt, gerade nirgends angemeldet'}</p>`;
    if (info.admin) return `${ip}<p class="muted small">Betreiber-Konto: kann hier nicht gesperrt oder gelöscht werden.</p>`;
    return `${ip}${info.block ? `<div class="block-note"><strong>🔒 Gesperrt seit ${new Date(info.block.at).toLocaleDateString('de-CH', { ...ZURICH, day: 'numeric', month: 'long', year: 'numeric' })}</strong>
        <span>Grund: ${esc(info.block.reason)}</span>
        ${info.ip_block ? `<span>Neue Konten von IP ${esc(info.ip_block.ip)} sind bis ${longDate(info.ip_block.until)} gesperrt.</span>` : ''}</div>` : ''}
      <div class="row-actions account-tools">
        <button class="btn" type="button" data-tool="message">Mitteilung schicken</button>
        ${info.block ? '<button class="btn" type="button" data-tool="unblock">Sperre aufheben</button><button class="btn" type="button" data-tool="block">Sperre ändern</button>'
    : '<button class="btn" type="button" data-tool="block">Konto sperren</button>'}
        <button class="btn danger" type="button" data-tool="delete">Konto löschen</button>
      </div>`;
  }

  function wireAccountTools(body, info, reload) {
    body.querySelectorAll('[data-tool]').forEach((b) => {
      b.onclick = async () => {
        if (b.dataset.tool === 'message') return openMessageDialog(info);
        if (b.dataset.tool === 'block') return openBlockDialog(info, reload);
        if (b.dataset.tool === 'delete') return openAdminDeleteDialog(info);
        const ok = await confirmDialog({ title: 'Sperre aufheben?', text: `${info.name} kann sich danach wieder anmelden und hat alle Sets wieder.${info.ip_block ? ' Auch die IP-Sperre endet.' : ''}`, confirmLabel: 'Aufheben' });
        if (!ok) return;
        let res;
        try { res = await sb.rpc('admin_unblock_account', { account: info.id }); } catch (e) { res = { error: e }; }
        toast(res.error ? authMessage(adminError(res.error)) : `${info.name} ist nicht mehr gesperrt.`);
        reload();
      };
    });
  }

  // info: Kontodaten für den Betreiber, bei Gästen null
  function drawProfile(body, p, info, reload) {
    if (!p) { // Konto ohne Statistik: nur die Kontodaten
      document.title = `${info.name} · Statistik · Free Quiz`;
      app.querySelector('h1').textContent = info.name;
      body.innerHTML = `
        <p class="profile-mail">${esc(info.email)}</p>
        <p class="muted">Konto seit ${new Date(info.created).toLocaleDateString('de-CH', { ...ZURICH, day: 'numeric', month: 'long', year: 'numeric' })}</p>
        ${accountTools(info)}
        <p class="muted small">Zu diesem Konto gibt es keine Statistik. Die Person hat sie nicht erlaubt oder war noch nicht da.</p>`;
      return wireAccountTools(body, info, reload);
    }
    const { days, sessions } = p;
    const total = sessions.reduce((a, s) => a + (new Date(s.end) - new Date(s.start)), 0);
    const active = days.filter((d) => d.views > 0 || d.seconds > 0).length;
    const top = p.hours.indexOf(Math.max(...p.hours));
    const fullDate = (t) => new Date(t).toLocaleDateString('de-CH', { ...ZURICH, day: 'numeric', month: 'long', year: 'numeric' });
    const last = sessions[0];
    const lastText = !last ? '' : last.online ? 'jetzt da'
      : `zuletzt da am ${new Date(last.end).toLocaleString('de-CH', { ...ZURICH, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`;
    const mins = (sec) => Math.round(sec / 60);
    const dayItems = days.map((d) => ({ value: mins(d.seconds), title: longDay(d.day), lines: [FQ.durationText(d.seconds * 1000), plural(d.views, 'Aufruf', 'Aufrufe')] }));
    const hourItems = p.hours.map((sec, h) => ({ value: mins(sec), title: `${h}–${h + 1} Uhr`, lines: [sec > 0 ? FQ.durationText(sec * 1000) : 'nie da'] }));
    dayItems.forEach((d, i) => { if (!days[i].seconds) d.lines[0] = 'keine Zeit erfasst'; });

    document.title = `${p.name} · Statistik · Free Quiz`;
    app.querySelector('h1').textContent = p.name;
    body.innerHTML = `
      ${info ? `<p class="profile-mail">${esc(p.email)}</p>
      <p class="muted">Konto seit ${fullDate(p.created)}${lastText ? ` · ${lastText}` : ''}</p>
      ${accountTools(info)}`
      : `<p class="profile-mail">${STATS_LABELS.device[p.device]} · ${STATS_LABELS.region[p.region]}</p>
      <p class="muted">Nicht angemeldet · erster Besuch am ${fullDate(p.created)}${lastText ? ` · ${lastText}` : ''}</p>`}
      <div class="stats profile">
        <div><span class="num">${sessions.length ? FQ.durationText(total) : '–'}</span>Zeit in 30 Tagen</div>
        <div><span class="num">${statsNum(sessions.length)}</span>${sessions.length === 1 ? 'Besuch' : 'Besuche'} an ${plural(active, 'Tag', 'Tagen')}</div>
        <div><span class="num">${sessions.length ? FQ.durationText(total / sessions.length) : '–'}</span>pro Besuch im Schnitt</div>
      </div>
      <section class="stat-box"><h2>Minuten pro Tag</h2>${columnChart(dayItems, { labels: threeLabels(days), minMax: 10 })}
        <details class="stat-table"><summary>Als Tabelle anzeigen</summary>
          <table><thead><tr><th>Tag</th><th>Zeit</th><th>Aufrufe</th></tr></thead>
          <tbody>${[...days].reverse().map((d) => `<tr><td>${statsDate(d.day, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>${d.seconds ? FQ.durationText(d.seconds * 1000) : '–'}</td><td>${statsNum(d.views)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>
      <section class="stat-box"><h2>Minuten nach Uhrzeit</h2>${columnChart(hourItems, { labels: ['0 Uhr', '12 Uhr', '24 Uhr'], minMax: 10 })}
        ${p.hours[top] > 0 ? `<p class="muted small">Am meisten Zeit zwischen ${top} und ${top + 1} Uhr.</p>` : ''}
      </section>
      <section class="stat-box"><h2>Alle Besuche</h2>${sessionTable(sessions, false)}</section>
      <p class="muted small">Gezeigt wird nur, was mit Zustimmung zu „Statistik“ erfasst wurde. ${info ? `Uhrzeiten gibt es seit dem 23. Dezember 2026.
        Ist jemand auf zwei Geräten gleichzeitig da, zählt die Zeit doppelt.` : 'Ein Gast ist ein Browser: Dieselbe Person auf einem anderen Gerät ist ein anderer Gast.'}</p>`;
    const charts = body.querySelectorAll('.vchart');
    wireChart(charts[0], dayItems);
    wireChart(charts[1], hourItems);
    const more = body.querySelector('[data-more]');
    if (more) more.onclick = () => { statsAllSessions = true; drawProfile(body, p, info, reload); };
    if (info) wireAccountTools(body, info, reload);
  }

  function drawStats(body, st) {
    const num = statsNum;
    const date = statsDate;
    const short = statsShort;
    const { days } = st;
    const sum = (key) => days.reduce((a, d) => a + d[key], 0);
    const week = days.length <= 7;
    const today = days.length === 1; // „1 Tag“ zeigt die Stunden statt einer einzelnen Säule
    const all = statsWho === 'all';
    const [visits, views] = { all: ['visits', 'views'], accounts: ['account_visits', 'account_views'], guests: ['guest_visits', 'guest_views'] }[statsWho];
    const hours = st.hours.map((h) => ({ ...h, n: (statsWho === 'guests' ? 0 : h.accounts) + (statsWho === 'accounts' ? 0 : h.guests) }));
    const items = today
      ? hours.map((h) => ({ value: h.n, title: `${h.hour}–${h.hour + 1} Uhr`, lines: [
        ...(statsWho === 'guests' ? [] : [plural(h.accounts, 'Konto', 'Konten')]), ...(statsWho === 'accounts' ? [] : [plural(h.guests, 'Gast', 'Gäste')])] }))
      : days.map((d) => ({ value: d[visits], title: longDay(d.day), lines: [plural(d[visits], 'Besucher', 'Besucher'), plural(d[views], 'Aufruf', 'Aufrufe')] }));
    const groups = statsWho === 'guests' ? st.guest_groups : st.groups;
    const bars = (metric) => {
      const rows = Object.entries(groups[metric] || {}).sort((a, b) => b[1] - a[1]);
      const total = rows.reduce((a, [, n]) => a + n, 0);
      return rows.length ? `<ul class="hbars">${rows.map(([k, n]) => `
        <li><span class="hb-name">${esc(STATS_LABELS[metric][k] || k)}</span>
          <span class="hb-track"><span class="hb-fill" style="width:${(n / total) * 100}%"></span></span>
          <span class="hb-num">${num(n)}<small>${FQ.shareText(n, total)}</small></span></li>`).join('')}</ul>` : '<p class="muted small">Noch keine Daten.</p>';
    };
    const sessions = [...(statsWho === 'guests' ? [] : st.sessions), ...(statsWho === 'accounts' ? [] : st.guest_sessions)]
      .sort((a, b) => new Date(b.start) - new Date(a.start));
    const online = new Set(sessions.filter((s) => s.online).map((s) => s.id)).size;
    const people = (list, limit) => `<div class="stat-table accounts"><table>
          <thead><tr><th>Name</th><th>Tage</th><th>Aufrufe</th><th>Zuletzt</th></tr></thead>
          <tbody>${list.slice(0, limit).map((a) => `<tr><td>${profileLink(a)}</td><td>${num(a.days)}</td><td>${num(a.views)}</td><td>${a.last === days[days.length - 1].day ? 'heute' : short(a.last)}</td></tr>`).join('')}</tbody></table></div>`;
    [...st.sessions, ...(st.accounts || []), ...(st.blocked || [])].forEach((a) => statsNames.set(a.id, a.name));
    body.innerHTML = `
      <div class="stats">
        <div><span class="num">${num(days[days.length - 1][visits])}</span>Besucher heute</div>
        ${today ? `<div><span class="num">${num(online)}</span>gerade da</div>` : `<div><span class="num">${num(sum(visits))}</span>Besuche in ${days.length} Tagen</div>`}
        <div><span class="num">${num(sum(views))}</span>Seitenaufrufe</div>
      </div>
      <section class="stat-box">
        <h2>${today ? 'Heute nach Uhrzeit' : 'Besucher pro Tag'}</h2>
        ${columnChart(items, today ? { labels: ['0 Uhr', '12 Uhr', '24 Uhr'] } : week ? { each: true, labels: days.map((d) => statsDate(d.day, { day: 'numeric', month: 'numeric' })) } : { labels: threeLabels(days) })}
        ${today ? `<p class="muted small">So viele waren in der jeweiligen Stunde da. Wer länger bleibt, zählt in jeder Stunde.</p>` : ''}
        ${all && st.since && st.since > days[0].day ? `<p class="muted small">Gezählt wird seit dem ${date(st.since, { day: 'numeric', month: 'long', year: 'numeric' })}. Davor gibt es keine Zahlen.</p>` : ''}
        <details class="stat-table"><summary>Als Tabelle anzeigen</summary>
          ${today ? `<table><thead><tr><th>Uhrzeit</th><th>Anzahl</th></tr></thead>
          <tbody>${hours.map((h) => `<tr><td>${h.hour}–${h.hour + 1} Uhr</td><td>${num(h.n)}</td></tr>`).join('')}</tbody></table>`
          : `<table><thead><tr><th>Tag</th><th>Besucher</th><th>Aufrufe</th></tr></thead>
          <tbody>${[...days].reverse().map((d) => `<tr><td>${date(d.day, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>${num(d[visits])}</td><td>${num(d[views])}</td></tr>`).join('')}</tbody></table>`}
        </details>
      </section>
      ${statsWho === 'accounts' ? '<p class="muted small">Seiten, Geräte und Region gibt es bei Angemeldeten nicht, weil sie nicht pro Konto gespeichert werden. Du siehst sie unter „Alle“.</p>'
        : `<div class="stat-grid">
        ${all ? `<section class="stat-box"><h2>Seiten</h2>${bars('page')}</section>` : ''}
        <section class="stat-box"><h2>Geräte</h2>${bars('device')}</section>
        <section class="stat-box"><h2>Region</h2>${bars('region')}</section>
      </div>`}
      <section class="stat-box">
        <h2>Wer war wann da?</h2>
        ${sessionTable(sessions, true)}
      </section>
      ${statsWho === 'guests' ? '' : `<section class="stat-box">
        <h2>Angemeldete Konten</h2>
        ${st.accounts.length ? people(st.accounts) : '<p class="muted small">In diesem Zeitraum war noch kein angemeldetes Konto da.</p>'}
      </section>`}
      ${statsWho === 'accounts' ? '' : `<section class="stat-box">
        <h2>Gäste</h2>
        ${st.guests.length ? people(st.guests, statsAllGuests ? undefined : GUESTS_SHOWN) : '<p class="muted small">In diesem Zeitraum war noch kein Gast da.</p>'}
        ${!statsAllGuests && st.guests.length > GUESTS_SHOWN ? `<button class="btn" type="button" data-more-guests>Alle ${st.guests.length} anzeigen</button>` : ''}
        <p class="muted small">Ein Gast ist ein Browser ohne Anmeldung, der Statistik erlaubt und schon ein Set geöffnet hat. Handy und Computer derselben Person sind zwei Gäste.
          Wer sich anmeldet, zählt ab dann als Konto. Angaben zu Gästen werden nach 30 Tagen gelöscht.</p>
      </section>`}
      ${(st.blocked || []).length ? `<section class="stat-box">
        <h2>Gesperrte Konten</h2>
        <div class="stat-table blocked"><table>
          <thead><tr><th>Name</th><th>Grund</th></tr></thead>
          <tbody>${st.blocked.map((a) => `<tr><td>${profileLink(a)}</td><td>${esc(a.reason)}</td></tr>`).join('')}</tbody></table></div>
      </section>` : ''}
      ${(st.ips || []).length ? `<section class="stat-box">
        <h2>Gesperrte IP-Adressen</h2>
        <p class="muted small">Von hier kann sich niemand neu registrieren. Die Sperre endet nach 30 Tagen von selbst.</p>
        <div class="stat-table blocked"><table>
          <thead><tr><th>IP</th><th>Konto</th><th>Bis</th><th></th></tr></thead>
          <tbody>${st.ips.map((b) => `<tr><td>${esc(b.ip)}</td><td>${profileLink({ id: b.account, name: b.name })}${b.account ? '' : ' (gelöscht)'}</td><td>${new Date(b.until).toLocaleDateString('de-CH', { ...ZURICH, day: '2-digit', month: '2-digit' })}</td>
            <td><button class="link-btn" type="button" data-lift="${Number(b.id)}">Aufheben</button></td></tr>`).join('')}</tbody></table></div>
      </section>` : ''}
      <p class="muted small">Gezählt wird nur, wer „Statistik“ erlaubt hat. Ein Besucher ist ${statsWho === 'accounts' ? 'ein Konto' : 'ein Browser'} pro Tag: Wer an drei Tagen kommt, zählt als drei Besuche.
        ${all ? '„Alle“ kann von „Angemeldete“ und „Gäste“ zusammen abweichen, zum Beispiel weil dort auch zählt, wer noch nie ein Set geöffnet hat.' : ''}
        Deine eigenen Besuche mit diesem Konto zählen nicht mit.</p>`;

    const more = body.querySelector('[data-more]');
    if (more) more.onclick = () => { statsAllSessions = true; drawStats(body, st); };
    const moreGuests = body.querySelector('[data-more-guests]');
    if (moreGuests) moreGuests.onclick = () => { statsAllGuests = true; drawStats(body, st); };
    body.querySelectorAll('[data-lift]').forEach((b) => {
      b.onclick = async () => {
        const ok = await confirmDialog({ title: 'IP-Sperre aufheben?', text: 'Von diesem Anschluss kann man sich danach wieder neu registrieren. Ein gesperrtes Konto bleibt gesperrt.', confirmLabel: 'Aufheben' });
        if (!ok) return;
        let res;
        try { res = await sb.rpc('admin_lift_ip_block', { block: Number(b.dataset.lift) }); } catch (e) { res = { error: e }; }
        if (res.error) return toast(authMessage(adminError(res.error)));
        toast('IP-Sperre aufgehoben.');
        drawStats(body, { ...st, ips: st.ips.filter((x) => String(x.id) !== b.dataset.lift) });
      };
    });

    wireChart(body.querySelector('.vchart'), items);
  }

  // ---------- Hell / Dunkel ----------

  function updateThemeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    themeBtn.title = dark ? 'Zu hellem Design wechseln' : 'Zu dunklem Design wechseln';
  }
  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.classList.add('theme-switching'); // Farben weich überblenden
    root.dataset.theme = next;
    try { localStorage.setItem('free-quiz:theme', next); } catch (e) { /* egal */ }
    updateThemeButton();
    setTimeout(() => root.classList.remove('theme-switching'), 400);
  }
  themeBtn.onclick = toggleTheme;
  updateThemeButton();

  // ---------- Start ----------

  window.addEventListener('hashchange', route);
  route();
  initAccount();
})();
