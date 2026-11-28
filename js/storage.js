/*
 * Free Quiz – Speichern im Browser (localStorage).
 * Die Daten bleiben auf diesem Gerät in diesem Browser.
 */
(function (root) {
  'use strict';

  const KEY = 'free-quiz:data:v1';

  root.Store = {
    load() {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { sets: [], settings: {} };
      try {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.sets)) return { sets: d.sets, settings: d.settings || {} };
      } catch (e) {
        console.warn('Gespeicherte Daten konnten nicht gelesen werden.', e);
      }
      // Kaputte Daten nicht einfach überschreiben, sondern beiseitelegen.
      localStorage.setItem(KEY + ':kaputt:' + Date.now(), raw);
      return { sets: [], settings: {} };
    },

    save(data) {
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
        return true;
      } catch (e) {
        alert('Speichern hat nicht geklappt (Speicher voll?). Lade bitte eine Sicherung herunter.');
        return false;
      }
    },
  };
})(window);
