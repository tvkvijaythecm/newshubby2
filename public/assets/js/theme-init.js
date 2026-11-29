/* Runs in <head> before paint to apply the saved theme and avoid a flash. */
(function () {
  try {
    var t = JSON.parse(localStorage.getItem('nh-theme') || 'null');
    if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
