/*
 * Free Quiz – Oberfläche
 * Seiten (über die Adresse nach dem #):
 *   #/            Startseite mit allen Sets
 *   #/new         Neues Set
 *   #/set/ID      Übersicht eines Sets
 *   #/edit/ID     Set bearbeiten
 *   #/cards/ID    Karteikarten
 *   #/learn/ID    Lernmodus
 */
(function () {
  'use strict';

  const FQ = window.FQ;
  const app = document.getElementById('app');
  let data = Store.load();
  // Ältere gespeicherte Daten auf das aktuelle Format bringen
  data.sets.forEach((set) => set.cards.forEach((c) => { c.progress = FQ.validProgress(c.progress); }));
  let cleanup = []; // wird beim Seitenwechsel aufgeräumt (Tasten, Timer)

  // ---------- Hilfsfunktionen ----------

  const $ = (sel) => app.querySelector(sel);
  const save = () => Store.save(data);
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

  // Status im Lernmodus als kleines Etikett
  function learnState(card) {
    if (!card.progress) return '<span class="pill new" title="Im Lernmodus noch nicht abgefragt">neu</span>';
    if (card.progress.known) return '<span class="pill known" title="Im Lernmodus gekonnt">gekonnt</span>';
    return '<span class="pill learning" title="Im Lernmodus noch nicht gekonnt">üben</span>';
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
      cards: cards.map((c) => ({ id: FQ.uid(), term: c.term, definition: c.definition, progress: null, flash: null })),
      created: now,
      updated: now,
    };
  }

  // ---------- Router ----------

  function route() {
    cleanup.forEach((fn) => fn());
    cleanup = [];
    const [, view, id] = location.hash.slice(1).split('/');
    const set = id ? findSet(id) : null;

    if (view === 'new') renderEditor(null);
    else if (['set', 'edit', 'cards', 'learn'].includes(view) && !set) location.hash = '#/';
    else if (view === 'set') renderSet(set);
    else if (view === 'edit') renderEditor(set);
    else if (view === 'cards') renderFlashcards(set);
    else if (view === 'learn') renderLearn(set);
    else renderHome();
    window.scrollTo(0, 0);
  }

  // ---------- Startseite ----------

  function renderHome() {
    const sets = [...data.sets].sort((a, b) => b.updated - a.updated);
    document.title = 'Free Quiz';
    app.innerHTML = `
      <div class="page-head">
        <h1>Deine Lernsets</h1>
        ${sets.length ? '<a class="btn primary" href="#/new">+ Neues Set</a>' : ''}
      </div>
      ${sets.length ? `<div class="grid">${sets.map(setTile).join('')}</div>` : `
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
        <h2>Sicherung</h2>
        <p class="muted">Deine Sets werden nur in diesem Browser gespeichert. Lade ab und zu eine Sicherung herunter.
          Damit kannst du sie auch auf ein anderes Gerät übertragen.</p>
        <div class="row-actions">
          <button class="btn" id="exportBtn" type="button" ${sets.length ? '' : 'disabled'}>Sicherung herunterladen</button>
          <label class="btn">Sicherung laden<input type="file" id="importFile" accept=".json,application/json" hidden></label>
        </div>
      </section>
      ${sets.length ? `<p class="muted small demo-hint">Zum Ausprobieren:
        <button class="link-btn demo-btn" type="button">Beispiel-Set mit ${DEMO_PAIRS.length} Englisch-Vokabeln hinzufügen</button></p>` : ''}`;

    app.querySelectorAll('.demo-btn').forEach((btn) => {
      btn.onclick = () => {
        const set = newSet('Beispiel: Englisch-Vokabeln', DEMO_PAIRS.map(([term, definition]) => ({ term, definition })));
        data.sets.push(set);
        save();
        location.hash = `#/set/${set.id}`;
      };
    });
    $('#exportBtn').onclick = exportData;
    $('#importFile').onchange = (e) => {
      if (e.target.files[0]) importFile(e.target.files[0]);
      e.target.value = '';
    };
  }

  function setTile(set) {
    const st = FQ.setStats(set.cards);
    return `<a class="tile" href="#/set/${esc(set.id)}">
      <h3>${esc(set.title)}</h3>
      <p class="muted">${plural(st.total, 'Karte', 'Karten')}${st.total - st.known ? ` · <strong class="due">${st.total - st.known} zu lernen</strong>` : ' · alles gelernt ✓'}</p>
      ${progressBar(st)}
    </a>`;
  }

  function exportData() {
    const payload = { app: 'free-quiz', version: 1, exported: new Date().toISOString(), sets: data.sets };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `free-quiz-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importFile(file) {
    try {
      const json = JSON.parse(await file.text());
      const sets = FQ.sanitizeImport(json, data.sets.map((s) => s.id));
      if (!sets.length) throw new Error('Die Datei enthält keine Sets.');
      data.sets.push(...sets);
      save();
      toast(`${plural(sets.length, 'Set', 'Sets')} geladen.`);
      renderHome();
    } catch (err) {
      toast(err instanceof SyntaxError ? 'Diese Datei ist keine gültige Sicherung.' : err.message, true);
    }
  }

  // ---------- Set-Übersicht ----------

  function renderSet(set) {
    const st = FQ.setStats(set.cards);
    const fc = FQ.flashCounts(set.cards);
    const hasCards = set.cards.length > 0;
    document.title = `${set.title} · Free Quiz`;
    app.innerHTML = `
      <a class="back" href="#/">‹ Alle Sets</a>
      <div class="page-head">
        <h1>${esc(set.title)}</h1>
        <a class="btn" href="#/edit/${set.id}">Bearbeiten</a>
      </div>
      ${hasCards ? `
      <div class="modes">
        <a class="mode" href="#/cards/${set.id}">
          <span class="mode-icon cards" aria-hidden="true"></span>
          <strong>Karteikarten</strong><span class="muted">Umdrehen und einordnen${fc.known ? ` · ${fc.known} von ${st.total} kann ich` : ''}</span>
        </a>
        <a class="mode" href="#/learn/${set.id}">
          <span class="mode-icon learn" aria-hidden="true"></span>
          <strong>Lernen</strong><span class="muted">Antworten eintippen · ${st.total - st.known ? `${st.total - st.known} zu lernen` : 'alles gelernt ✓'}</span>
        </a>
      </div>
      <div class="stats">
        <div><span class="num">${st.new}</span>Neu</div>
        <div><span class="num learning">${st.learning}</span>Am Lernen</div>
        <div><span class="num known">${st.known}</span>Gekonnt</div>
      </div>
      ${progressBar(st, 'large')}` : '<p class="empty">Dieses Set hat noch keine Karten. <a href="#/edit/' + set.id + '">Jetzt Karten hinzufügen</a></p>'}
      ${cardGroups(set.cards, fc)}
      ${hasCards ? '<button class="btn subtle" id="resetBtn" type="button">Lernfortschritt zurücksetzen</button>' : ''}`;

    const resetBtn = $('#resetBtn');
    if (resetBtn) resetBtn.onclick = () => {
      if (!confirm('Lernfortschritt für dieses Set wirklich zurücksetzen? Alle Karten gelten dann wieder als neu, auch die Stapel „Kann ich“ und „Noch lernen“.')) return;
      set.cards.forEach((c) => { c.progress = null; c.flash = null; });
      touch(set);
      renderSet(set);
      toast('Fortschritt zurückgesetzt.');
    };
  }

  // Kartenliste, aufgeteilt in die Stapel aus den Karteikarten
  function cardGroups(cards, fc) {
    const list = (items) => `<ul class="card-list">
      ${items.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span>${learnState(c)}</li>`).join('')}
    </ul>`;
    if (!fc.known && !fc.learning) {
      return `<h2>${plural(cards.length, 'Karte', 'Karten')}</h2>${list(cards)}`;
    }
    const groups = [
      ['learning', 'Noch zu lernen', cards.filter((c) => c.flash === 'learning')],
      ['known', 'Kann ich', cards.filter((c) => c.flash === 'known')],
      ['unseen', 'Noch nicht eingeordnet', cards.filter((c) => c.flash !== 'known' && c.flash !== 'learning')],
    ];
    return groups.filter(([, , items]) => items.length).map(([key, title, items]) => `
      <h2 class="group-head ${key}"><span class="dot"></span>${title} <span class="muted">${items.length}</span></h2>
      ${list(items)}`).join('');
  }

  // ---------- Editor ----------

  function renderEditor(set) {
    const isNew = !set;
    const backHref = isNew ? '#/' : `#/set/${set.id}`;
    document.title = `${isNew ? 'Neues Set' : 'Bearbeiten'} · Free Quiz`;
    app.innerHTML = `
      <a class="back" href="${backHref}">‹ ${isNew ? 'Alle Sets' : 'Zurück zum Set'}</a>
      <h1>${isNew ? 'Neues Lernset' : 'Set bearbeiten'}</h1>
      <label class="field"><span>Titel</span>
        <input id="title" maxlength="120" placeholder="z. B. Englisch Unit 3" value="${esc(set ? set.title : '')}">
      </label>
      <details class="import">
        <summary>Ganze Liste einfügen</summary>
        <p class="muted">Eine Karte pro Zeile. Trenne Begriff und Definition mit Tabulator, Semikolon oder einem
          Bindestrich mit Leerzeichen, z. B. <code>das Haus - the house</code>. Zwei Spalten aus Excel oder Word
          kannst du direkt hineinkopieren.</p>
        <textarea id="bulk" rows="6" placeholder="das Haus - the house&#10;der Hund; the dog"></textarea>
        <button class="btn" id="bulkBtn" type="button">Karten übernehmen</button>
      </details>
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
      if (rows.children.length > 1) row.remove();
      else row.querySelectorAll('textarea').forEach((t) => { t.value = ''; autoGrow(t); });
      renumber();
    });
    rows.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && e.target.classList.contains('def')
        && e.target.closest('.edit-row') === rows.lastElementChild) {
        e.preventDefault();
        addRow({}, true);
      }
    });

    $('#addRow').onclick = () => addRow({}, true);

    $('#bulkBtn').onclick = () => {
      const { cards, skipped } = FQ.parseImport($('#bulk').value);
      if (!cards.length) {
        toast('Keine Karten erkannt. Ist zwischen Begriff und Definition ein Trennzeichen?', true);
        return;
      }
      [...rows.children].filter(isEmptyRow).forEach((r) => r.remove());
      cards.forEach((c) => addRow(c));
      $('#bulk').value = '';
      $('.import').open = false;
      toast(`${plural(cards.length, 'Karte', 'Karten')} übernommen`
        + (skipped.length ? `, Zeile ${skipped.join(', ')} übersprungen.` : '.'), skipped.length > 0);
    };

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
          flash: unchanged ? prev.flash || null : null,
        };
      });

      let target = set;
      if (isNew) {
        target = newSet(title, []);
        data.sets.push(target);
      }
      target.title = title;
      target.cards = cards;
      touch(target);
      toast('Gespeichert.');
      location.hash = `#/set/${target.id}`;
    };

    const deleteBtn = $('#deleteBtn');
    if (deleteBtn) deleteBtn.onclick = () => {
      if (!confirm(`„${set.title}“ wirklich löschen? Das kann nicht rückgängig gemacht werden.`)) return;
      data.sets = data.sets.filter((s) => s !== set);
      save();
      toast('Set gelöscht.');
      location.hash = '#/';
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

    function piles(learning, known) {
      return `<div class="pile-stats">
        <div class="pile learning"><span class="num">${learning}</span>Noch lernen</div>
        <div class="pile known"><span class="num">${known}</span>Kann ich</div>
      </div>`;
    }

    // ----- Startauswahl -----

    function startScreen() {
      const counts = FQ.flashCounts(set.cards);
      if (!counts.known) return start(allIds()); // noch nichts gekonnt -> direkt alle
      phase = 'start';
      const todo = set.cards.filter((c) => c.flash !== 'known').map((c) => c.id);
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
        <p class="muted center small">Antippen oder Leertaste: umdrehen · Wischen oder ← →: einordnen</p>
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
        FQ.flashMark(s, status, card.flash || null);
        card.flash = status;
        touch(set);
        resetCard();
        busy = false;
        show();
      }, 260);
    }

    function undo() {
      if (busy || !s || !s.history.length) return;
      const last = FQ.flashUndo(s);
      byId.get(last.id).flash = last.prev;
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
      current: null, phase: 'ask', undo: null, timer: null,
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

    function startRound() {
      s.queue = FQ.pickSession(set.cards, { size: 10 });
      s.roundIds = [...s.queue];
      s.firstTry = new Map();
      if (!s.queue.length) return allDone();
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

      stage.className = 'stage';
      stage.innerHTML = `
        <div class="question">
          <span class="label">${showTerm ? 'Begriff' : 'Definition'}</span>
          <div class="prompt">${esc(prompt)}</div>
        </div>
        <p class="muted small">Tippe die ${s.current.answerLabel} ein</p>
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
      if (firstAttempt) s.firstTry.set(card.id, true);
      const idx = s.queue.indexOf(card.id);
      if (idx !== -1) s.queue.splice(idx, 1);
      touch(set);
      next();
    }

    function next() {
      clearTimeout(s.timer);
      ask();
    }

    // Gekonnte Karten wieder freigeben, um alles nochmal abzufragen
    function repeatAll() {
      set.cards.forEach((c) => { if (c.progress) c.progress.known = false; });
      touch(set);
      startRound();
    }

    function summary() {
      s.phase = 'summary';
      const total = s.roundIds.length;
      const right = s.roundIds.filter((id) => s.firstTry.get(id)).length;
      const missed = s.roundIds.filter((id) => !s.firstTry.get(id))
        .map((id) => set.cards.find((c) => c.id === id));
      const st = FQ.setStats(set.cards);
      const open = st.total - st.known;
      stage.className = 'stage';
      stage.innerHTML = `
        <div class="summary">
          <div class="big-check ${open ? 'partial' : ''}" aria-hidden="true">${open ? '✓' : '★'}</div>
          <h2>${open ? (right === total ? 'Perfekte Runde!' : 'Runde geschafft!') : 'Du kannst jetzt alle Karten!'}</h2>
          <p><strong>${right} von ${total}</strong> beim ersten Versuch richtig${right ? '. Die kommen nicht mehr dran.' : '.'}</p>
          ${missed.length ? `
            <h3>Kommen in der nächsten Runde wieder</h3>
            <ul class="card-list compact">
              ${missed.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`).join('')}
            </ul>` : ''}
          ${progressBar(st, 'large')}
          <p class="muted">${st.known} von ${plural(st.total, 'Karte', 'Karten')} gekonnt${open ? `, noch ${open} zu lernen` : ''}.</p>
          <div class="row-actions center">
            <a class="btn" href="#/set/${set.id}">Zur Übersicht</a>
            ${open
              ? '<button class="btn primary" id="againBtn" type="button">Nächste Runde <span class="keys">(Enter)</span></button>'
              : '<button class="btn" id="repeatBtn" type="button">Alles nochmal abfragen</button>'}
          </div>
        </div>`;
      const againBtn = $('#againBtn');
      if (againBtn) againBtn.onclick = startRound;
      const repeatBtn = $('#repeatBtn');
      if (repeatBtn) repeatBtn.onclick = repeatAll;
    }

    function allDone() {
      s.phase = 'done';
      updateBar();
      stage.className = 'stage';
      stage.innerHTML = `
        <div class="summary">
          <div class="big-check" aria-hidden="true">★</div>
          <h2>Du kannst alle ${plural(set.cards.length, 'Karte', 'Karten')}!</h2>
          <p class="muted">Gekonnte Karten kommen im Lernmodus nicht mehr dran.
            Willst du trotzdem alles nochmal abfragen, zum Beispiel vor dem Test?</p>
          <div class="row-actions center">
            <a class="btn" href="#/set/${set.id}">Zur Übersicht</a>
            <button class="btn primary" id="repeatBtn" type="button">Alles nochmal abfragen</button>
          </div>
        </div>`;
      $('#repeatBtn').onclick = repeatAll;
    }

    onKey((e) => {
      if (e.target === dirSel || e.key !== 'Enter') return;
      if (s.phase === 'ask') { e.preventDefault(); checkWritten(); }
      else if (s.phase === 'feedback') { e.preventDefault(); next(); }
      else if (s.phase === 'summary' && $('#againBtn')) { e.preventDefault(); startRound(); }
    });

    startRound();
  }

  // ---------- Start ----------

  window.addEventListener('hashchange', route);
  route();
})();
