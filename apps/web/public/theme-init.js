// Apply the last theme before first paint (the server value replaces it once loaded).
try {
  var t = localStorage.getItem('lp-theme');
  if (t) document.documentElement.dataset.theme = t;
} catch (e) {}
