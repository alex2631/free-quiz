// Design sofort setzen, bevor die Seite gezeichnet wird (kein weisses Aufblitzen).
// Standard: dunkel. Eigene Datei, weil die Sicherheitsregeln (netlify.toml) keine Skripte im HTML erlauben.
(function () {
  var theme = 'dark';
  try { theme = localStorage.getItem('free-quiz:theme') || 'dark'; } catch (e) {}
  document.documentElement.dataset.theme = theme;
})();
