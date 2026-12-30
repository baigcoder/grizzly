/*
 * A page that heals itself. While a new version of the site is going live, a visitor can be handed a page whose files
 * are not there yet, or no longer. The answer "not found" is then kept by the browser as long as the file would have
 * been (a year), so a plain refresh does not help. This asks for the page and its files again, past the browser's
 * store, and reloads once they are really there.
 *
 * It stands outside the build, under a fixed name, because it must work when the built files are the ones missing. No
 * inline script: the security policy forbids them. After start-up the app calls it itself (src/recover.ts).
 */
(function () {
  var KEY = 'grizzly_recover_v1';
  var WINDOW_MS = 120000;
  var MAX_RELOADS = 2;
  var WAITS = [0, 2000, 5000];
  var running = null;

  function reloads() {
    var kept = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    return kept.filter(function (at) {
      return Date.now() - at < WINDOW_MS;
    });
  }

  function wait(ms) {
    return new Promise(function (done) {
      setTimeout(done, ms);
    });
  }

  function fresh(url) {
    return fetch(url, { cache: 'reload', credentials: 'same-origin' });
  }

  /** Files this page asked for and did not get. The error itself may name only the page's file, not the one missing below
      it, and Safari names none; a browser that does not tell the status has all of them asked for again. */
  function missing(url) {
    var urls = performance
      .getEntriesByType('resource')
      .filter(function (entry) {
        return /\/assets\/[^/]+\.(js|css)$/.test(entry.name) && !(entry.responseStatus > 0 && entry.responseStatus < 400);
      })
      .map(function (entry) {
        return entry.name;
      });
    return url && urls.indexOf(url) < 0 ? urls.concat(url) : urls;
  }

  /** True once the page and every file it names have been fetched again. */
  function refresh(alsoUrl) {
    return fresh(location.href.split('#')[0])
      .then(function (answer) {
        return answer.text();
      })
      .then(function (html) {
        var files = html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [];
        // a missing file may belong to the version that has just gone, so its answer does not count; but it is waited
        // for, or the reload would cut it off and find the stored "not found" again
        var asked = missing(alsoUrl).map(function (file) {
          return fresh(file).catch(function () {});
        });
        return Promise.all(asked).then(function () {
          return Promise.all(
            files.map(function (file) {
              return fresh(file).then(function (answer) {
                return answer.ok;
              });
            })
          );
        }).then(function (found) {
          return found.length > 0 && found.every(Boolean);
        });
      });
  }

  /** Resolves false when there is nothing (more) to be done; otherwise the page reloads and it never resolves. */
  function recover(url) {
    if (running) return running;
    running = (function attempt(turn) {
      if (turn >= WAITS.length) return Promise.resolve(false);
      return wait(WAITS[turn])
        .then(function () {
          return refresh(url);
        })
        .catch(function () {
          return false; // no connection: a reload would only swap this page for the browser's error page
        })
        .then(function (ready) {
          if (!ready) return attempt(turn + 1);
          var before = reloads();
          if (before.length >= MAX_RELOADS) return false;
          sessionStorage.setItem(KEY, JSON.stringify(before.concat(Date.now())));
          location.reload();
          return new Promise(function () {});
        });
    })(0).catch(function () {
      return false; // storage is blocked: without a count of the reloads they could go on for ever
    });
    running.then(function () {
      running = null;
    });
    return running;
  }

  window.grizzlyRecover = recover;

  // Before the app has started: its own script or style sheet did not arrive.
  addEventListener(
    'error',
    function (event) {
      var el = event.target;
      if (window.grizzlyStarted || !el || !el.tagName) return;
      var url = el.tagName === 'SCRIPT' ? el.src : el.tagName === 'LINK' && el.rel === 'stylesheet' ? el.href : '';
      if (url.indexOf('/assets/') > 0) recover(url);
    },
    true
  );
})();
