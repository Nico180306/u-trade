(function () {
  var key = 'utrade:theme';
  var pref = 'system';
  try {
    var stored = window.localStorage.getItem(key);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      pref = stored;
    }
  } catch (_) {
    // Almacenamiento bloqueado o modo privado restrictivo: usar tema del sistema.
  }

  var prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  var isDark = pref === 'dark' || (pref === 'system' && prefersDark);
  var root = document.documentElement;

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  var colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  }

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', isDark ? '#0e1412' : '#105540');
  }
})();
