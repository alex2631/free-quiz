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
    return `<div class="bar ${extraClass}" title="${st.known} sitzen, ${st.learning} am Lernen, ${st.new} neu">
      <span class="known" style="width:${pct(st.known)}"></span><span class="learning" style="width:${pct(st.learning)}"></span>
    </div>`;
  }

  function levelDots(card) {
    const box = card.progress ? card.progress.box : 0;
    let dots = '';
    for (let i = 1; i <= FQ.MAX_BOX; i++) dots += `<i class="${i <= box ? 'on' : ''}"></i>`;
    return `<span class="level" title="${card.progress ? `Stufe ${box} von ${FQ.MAX_BOX}` : 'Noch nicht gelernt'}">${dots}</span>`;
  }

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
            <button class="btn" id="demoBtn" type="button">Beispiel-Set ausprobieren</button>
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
      </section>`;

    const demoBtn = $('#demoBtn');
    if (demoBtn) demoBtn.onclick = () => {
      const pairs = [
        ['das Haus', 'the house'], ['der Hund', 'the dog'], ['die Katze', 'the cat'],
        ['der Baum', 'the tree'], ['das Buch', 'the book'], ['die Schule', 'the school'],
        ['lernen', 'to learn'], ['schnell', 'fast / quick'],
      ];
      const set = newSet('Beispiel: Englisch-Vokabeln', pairs.map(([term, definition]) => ({ term, definition })));
      data.sets.push(set);
      save();
      location.hash = `#/set/${set.id}`;
    };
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
      <p class="muted">${plural(st.total, 'Karte', 'Karten')}${st.due ? ` · <strong class="due">${st.due} zu lernen</strong>` : ' · alles erledigt ✓'}</p>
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
          <strong>Karteikarten</strong><span class="muted">Durchblättern und umdrehen</span>
        </a>
        <a class="mode" href="#/learn/${set.id}">
          <span class="mode-icon learn" aria-hidden="true"></span>
          <strong>Lernen</strong><span class="muted">Abfragen mit Auswahl und Eintippen${st.due ? ` · ${st.due} zu lernen` : ''}</span>
        </a>
      </div>
      <div class="stats">
        <div><span class="num">${st.new}</span>Neu</div>
        <div><span class="num learning">${st.learning}</span>Am Lernen</div>
        <div><span class="num known">${st.known}</span>Sitzt</div>
      </div>
      ${progressBar(st, 'large')}` : '<p class="empty">Dieses Set hat noch keine Karten. <a href="#/edit/' + set.id + '">Jetzt Karten hinzufügen</a></p>'}
      <h2>${plural(st.total, 'Karte', 'Karten')}</h2>
      <ul class="card-list">
        ${set.cards.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span>${levelDots(c)}</li>`).join('')}
      </ul>
      ${hasCards ? '<button class="btn subtle" id="resetBtn" type="button">Lernfortschritt zurücksetzen</button>' : ''}`;

    const resetBtn = $('#resetBtn');
    if (resetBtn) resetBtn.onclick = () => {
      if (!confirm('Lernfortschritt für dieses Set wirklich zurücksetzen? Alle Karten gelten dann wieder als neu.')) return;
      set.cards.forEach((c) => { c.progress = null; });
      touch(set);
      renderSet(set);
      toast('Fortschritt zurückgesetzt.');
    };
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
        return { id: prev ? prev.id : FQ.uid(), term: c.term, definition: c.definition, progress: unchanged ? prev.progress : null };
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

  function renderFlashcards(set) {
    if (!set.cards.length) { location.hash = `#/set/${set.id}`; return; }
    const n = set.cards.length;
    const st = { order: set.cards.map((_, i) => i), pos: 0, flipped: false };
    document.title = `Karteikarten · ${set.title}`;

    app.innerHTML = `
      <a class="back" href="#/set/${set.id}">‹ ${esc(set.title)}</a>
      <div class="fc-wrap">
        <div class="fc-top">
          <span id="counter" class="counter"></span>
          <div class="row-actions">
            <button class="btn small" id="shuffleBtn" type="button">Mischen</button>
            <button class="btn small" id="swapBtn" type="button">Seiten tauschen</button>
          </div>
        </div>
        <div class="bar thin"><span class="known" id="fcBar"></span></div>
        <div id="fcMain">
          <div class="flashcard" id="card" tabindex="0" role="button" aria-label="Karte umdrehen">
            <div class="face front"><span class="label"></span><div class="text"></div></div>
            <div class="face back"><span class="label"></span><div class="text"></div></div>
          </div>
          <p class="muted center small">Klicken oder Leertaste zum Umdrehen · Pfeiltasten zum Blättern</p>
          <div class="fc-nav">
            <button class="btn" id="prevBtn" type="button">‹ Zurück</button>
            <button class="btn primary" id="nextBtn" type="button">Weiter ›</button>
          </div>
        </div>
        <div id="fcDone" class="summary" hidden>
          <div class="big-check" aria-hidden="true">✓</div>
          <h2>Alle ${plural(n, 'Karte', 'Karten')} angeschaut!</h2>
          <p class="muted">Jetzt im Lernmodus testen, ob alles sitzt?</p>
          <div class="row-actions center">
            <button class="btn" id="againBtn" type="button">Nochmal durchgehen</button>
            <a class="btn primary" href="#/learn/${set.id}">Jetzt lernen</a>
          </div>
        </div>
      </div>`;

    const cardEl = $('#card');
    const front = cardEl.querySelector('.front');
    const back = cardEl.querySelector('.back');

    function unflipInstantly() {
      st.flipped = false;
      cardEl.classList.add('no-anim');
      cardEl.classList.remove('flipped');
      void cardEl.offsetWidth; // Browser zwingen, den Zustand ohne Animation zu übernehmen
      cardEl.classList.remove('no-anim');
    }

    function show() {
      const done = st.pos >= n;
      $('#fcMain').hidden = done;
      $('#fcDone').hidden = !done;
      $('#fcBar').style.width = `${(Math.min(st.pos + (done ? 0 : 1), n) / n) * 100}%`;
      if (done) {
        $('#counter').textContent = `${n} / ${n}`;
        return;
      }
      const c = set.cards[st.order[st.pos]];
      const reverse = !!data.settings.cardsReverse;
      const sides = reverse
        ? [['Definition', c.definition], ['Begriff', c.term]]
        : [['Begriff', c.term], ['Definition', c.definition]];
      front.querySelector('.label').textContent = sides[0][0];
      front.querySelector('.text').textContent = sides[0][1];
      back.querySelector('.label').textContent = sides[1][0];
      back.querySelector('.text').textContent = sides[1][1];
      $('#counter').textContent = `${st.pos + 1} / ${n}`;
      $('#prevBtn').disabled = st.pos === 0;
      $('#nextBtn').textContent = st.pos === n - 1 ? 'Fertig ✓' : 'Weiter ›';
    }

    const flip = () => { st.flipped = !st.flipped; cardEl.classList.toggle('flipped', st.flipped); };
    const go = (delta) => {
      const target = st.pos + delta;
      if (target < 0 || target > n) return;
      st.pos = target;
      unflipInstantly();
      show();
    };

    cardEl.onclick = flip;
    $('#nextBtn').onclick = () => go(1);
    $('#prevBtn').onclick = () => go(-1);
    $('#againBtn').onclick = () => { st.pos = 0; unflipInstantly(); show(); };
    $('#shuffleBtn').onclick = () => {
      st.order = FQ.shuffle(st.order);
      st.pos = 0;
      unflipInstantly();
      show();
      toast('Karten gemischt.');
    };
    $('#swapBtn').onclick = () => {
      data.settings.cardsReverse = !data.settings.cardsReverse;
      save();
      unflipInstantly();
      show();
    };

    onKey((e) => {
      if (st.pos >= n) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });

    show();
  }

  // ---------- Lernmodus ----------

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
      ask();
    }

    function updateBar() {
      const done = s.roundIds.filter((id) => !s.queue.includes(id)).length;
      $('#roundBar').style.width = `${(done / s.roundIds.length) * 100}%`;
    }

    function ask() {
      clearTimeout(s.timer);
      updateBar();
      if (!s.queue.length) return summary();
      const card = set.cards.find((c) => c.id === s.queue[0]);

      const dir = data.settings.direction || 'def';
      const showTerm = dir === 'def' ? true : dir === 'term' ? false : Math.random() < 0.5;
      const prompt = showTerm ? card.term : card.definition;
      const answer = showTerm ? card.definition : card.term;
      const pool = set.cards.map((c) => (showTerm ? c.definition : c.term));
      const distinctAnswers = new Set(pool.map(FQ.normalize)).size;
      const box = card.progress ? card.progress.box : 0;
      // Neue/schwache Karten: Auswahl. Sobald sie besser sitzen: selbst eintippen.
      const type = box < 2 && distinctAnswers >= 2 ? 'choice' : 'write';

      s.current = {
        card, answer, type,
        answerLabel: showTerm ? 'Definition' : 'Begriff',
        choices: type === 'choice' ? FQ.buildChoices(answer, pool, 4) : null,
      };
      s.phase = 'ask';

      stage.className = 'stage';
      stage.innerHTML = `
        <div class="question">
          <span class="label">${showTerm ? 'Begriff' : 'Definition'}</span>
          <div class="prompt">${esc(prompt)}</div>
        </div>
        ${type === 'choice' ? `
          <p class="muted small">Wähle die richtige ${s.current.answerLabel} <span class="keys">(Tasten 1–${s.current.choices.length})</span></p>
          <div class="choices">
            ${s.current.choices.map((c, i) => `<button class="choice" type="button" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(c)}</span></button>`).join('')}
          </div>` : `
          <p class="muted small">Tippe die ${s.current.answerLabel} ein</p>
          <input id="answer" class="answer-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Deine Antwort">
          <div class="row-actions">
            <button class="btn subtle" id="dontKnow" type="button">Weiß ich nicht</button>
            <span class="spacer"></span>
            <button class="btn primary" id="checkBtn" type="button">Prüfen</button>
          </div>`}
        <div id="feedback" class="feedback" aria-live="polite"></div>`;

      if (type === 'choice') {
        stage.querySelectorAll('.choice').forEach((btn) => {
          btn.onclick = () => {
            const chosen = s.current.choices[+btn.dataset.i];
            const ok = FQ.normalize(chosen) === FQ.normalize(answer);
            markChoices(btn);
            handleAnswer(chosen, ok ? 'correct' : 'wrong');
          };
        });
      } else {
        const input = $('#answer');
        input.focus();
        $('#checkBtn').onclick = checkWritten;
        $('#dontKnow').onclick = () => handleAnswer('', 'wrong');
      }
    }

    function checkWritten() {
      const given = $('#answer').value;
      if (!given.trim()) {
        $('#answer').focus();
        return;
      }
      handleAnswer(given, FQ.checkAnswer(given, s.current.answer));
    }

    function markChoices(clicked) {
      stage.querySelectorAll('.choice').forEach((btn) => {
        btn.disabled = true;
        const value = s.current.choices[+btn.dataset.i];
        if (FQ.normalize(value) === FQ.normalize(s.current.answer)) btn.classList.add('right');
        else if (btn === clicked) btn.classList.add('wrong');
      });
    }

    function handleAnswer(given, result) {
      if (s.phase !== 'ask') return;
      s.phase = 'feedback';
      const { card } = s.current;
      const correct = result === 'correct';
      const firstAttempt = !s.firstTry.has(card.id);

      s.undo = { card, prev: card.progress, firstAttempt };
      card.progress = FQ.applyResult(card.progress, correct);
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
      const input = $('#answer');
      if (input) input.disabled = true;
      const actions = stage.querySelector('.row-actions');
      if (actions) actions.remove();

      if (result === 'correct') {
        stage.classList.add('is-right');
        fb.innerHTML = `<p class="fb-title right">✓ Richtig!</p>`;
        s.timer = setTimeout(next, 900);
        return;
      }

      stage.classList.add('is-wrong');
      const written = s.current.type === 'write';
      fb.innerHTML = `
        <p class="fb-title wrong">${result === 'almost' ? 'Fast! Achte auf die Schreibweise.' : given ? 'Nicht ganz.' : 'Kein Problem, merk sie dir:'}</p>
        ${written && given ? `<p class="fb-line"><span class="muted">Deine Antwort</span><span class="given">${esc(given)}</span></p>` : ''}
        <p class="fb-line"><span class="muted">Richtig</span><strong>${esc(s.current.answer)}</strong></p>
        <div class="row-actions">
          ${written && given ? '<button class="btn subtle" id="overrideBtn" type="button">Ich hatte recht</button>' : ''}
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
      card.progress = FQ.applyResult(prev, true);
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

    function summary() {
      s.phase = 'summary';
      const total = s.roundIds.length;
      const right = s.roundIds.filter((id) => s.firstTry.get(id)).length;
      const missed = s.roundIds.filter((id) => !s.firstTry.get(id))
        .map((id) => set.cards.find((c) => c.id === id));
      const st = FQ.setStats(set.cards);
      stage.className = 'stage';
      stage.innerHTML = `
        <div class="summary">
          <div class="big-check ${right === total ? '' : 'partial'}" aria-hidden="true">${right === total ? '★' : '✓'}</div>
          <h2>${right === total ? 'Perfekte Runde!' : 'Runde geschafft!'}</h2>
          <p><strong>${right} von ${total}</strong> beim ersten Versuch richtig.</p>
          ${missed.length ? `
            <h3>Das solltest du dir nochmal anschauen</h3>
            <ul class="card-list compact">
              ${missed.map((c) => `<li><span class="term">${esc(c.term)}</span><span class="def">${esc(c.definition)}</span></li>`).join('')}
            </ul>` : ''}
          ${progressBar(st, 'large')}
          <p class="muted">${st.known} von ${plural(st.total, 'Karte sitzt', 'Karten sitzen')} schon richtig gut.</p>
          <div class="row-actions center">
            <a class="btn" href="#/set/${set.id}">Zur Übersicht</a>
            <button class="btn primary" id="againBtn" type="button">Nächste Runde</button>
          </div>
        </div>`;
      $('#againBtn').onclick = startRound;
    }

    onKey((e) => {
      if (e.target === dirSel) return;
      if (s.phase === 'ask' && s.current.type === 'choice' && /^[1-9]$/.test(e.key)) {
        const btn = stage.querySelector(`.choice[data-i="${+e.key - 1}"]`);
        if (btn) { e.preventDefault(); btn.click(); }
        return;
      }
      if (e.key !== 'Enter') return;
      if (s.phase === 'ask' && s.current.type === 'write') { e.preventDefault(); checkWritten(); }
      else if (s.phase === 'feedback') { e.preventDefault(); next(); }
      else if (s.phase === 'summary') { e.preventDefault(); startRound(); }
    });

    startRound();
  }

  // ---------- Start ----------

  window.addEventListener('hashchange', route);
  route();
})();
