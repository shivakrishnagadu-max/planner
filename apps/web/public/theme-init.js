// Apply the last theme before first paint (the server value replaces it once loaded).
// No stored theme (or an unknown one) defaults to Editorial Dusk.
try {
  var t = localStorage.getItem('lp-theme');
  var known = ['dusk', 'dusk-dark', 'cars', 'goals', 'sports', 'colourful', 'balloons', 'techie'];
  document.documentElement.dataset.theme = known.indexOf(t) >= 0 ? t : 'dusk';
} catch (e) {}
