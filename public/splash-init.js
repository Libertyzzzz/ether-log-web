(function initNextifySplash() {
  var root = document.documentElement;
  try {
    var path = window.location.pathname || '/';
    var isHome = path === '/' || path === '/index.html';
    var forceSplash = false;
    try {
      forceSplash = new URLSearchParams(window.location.search).get('splash') === '1';
    } catch (_) {
      forceSplash = false;
    }

    var ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    var isBot =
      /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|micromessenger|lighthouse|pagespeed|inspectiontool|googleother|bingpreview|headless|adsbot|storebot/i.test(
        ua,
      ) || Boolean(typeof navigator !== 'undefined' && navigator.webdriver);

    var seen = false;
    try {
      seen = window.sessionStorage.getItem('nextify_splash_seen') === '1';
    } catch (_) {
      seen = false;
    }

    if (forceSplash || (isHome && !seen && !isBot)) {
      root.dataset.nxSplash = 'active';
      window.__NX_SPLASH_START__ =
        typeof window.performance !== 'undefined' ? window.performance.now() : Date.now();
      window.__NX_SPLASH_DONE__ = false;

      try {
        window.sessionStorage.setItem('nextify_splash_seen', '1');
      } catch (_) {
        // Ignore storage restrictions in private browsing
      }

      window.setTimeout(function failSafeCleanup() {
        if (window.__NX_SPLASH_DONE__) return;
        window.__NX_SPLASH_DONE__ = true;
        delete root.dataset.nxSplash;
        var el = document.getElementById('nx-splash');
        if (el) el.remove();
        var styleEl = document.getElementById('nx-splash-style');
        if (styleEl) styleEl.remove();
      }, 4500);
    } else {
      root.dataset.nxSplash = 'skip';
      window.__NX_SPLASH_DONE__ = true;
    }
  } catch (_) {
    root.dataset.nxSplash = 'skip';
    window.__NX_SPLASH_DONE__ = true;
  }
})();
