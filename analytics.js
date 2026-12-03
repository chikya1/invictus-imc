/* Anonymous visit analytics for invictusimc.com. No cookies, no IP address stored, respects Do Not Track. */
(function () {
  try {
    if (navigator.doNotTrack === '1' || navigator.webdriver) return;
    var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
    var ss = function (k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} return null; };
    var rnd = function () { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); };
    var vid = ls('imc_vid') || rnd(); ls('imc_vid', vid);
    var sid = ss('imc_sid'); var newSession = !sid; if (!sid) { sid = rnd(); ss('imc_sid', sid); }
    var ua = navigator.userAgent || '';
    var device = /iPad|Tablet/i.test(ua) ? 'tablet' : (/Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop');
    var browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other';
    var q = new URLSearchParams(location.search);
    var page = location.pathname.replace(/\/$/, '') || '/';
    var queue = [], started = Date.now(), visibleMs = 0, lastShow = document.hidden ? 0 : Date.now();
    function push(ev, label, extra) {
      var e = { ev: ev, vid: vid, sid: sid, page: page, label: label || null, device: device, browser: browser };
      if (extra) for (var k in extra) e[k] = extra[k];
      queue.push(e);
      if (queue.length >= 10) flush();
    }
    function flush() {
      if (!queue.length) return;
      var data = JSON.stringify({ events: queue.splice(0, 20) });
      try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([data], { type: 'application/json' }))) return; } catch (e) {}
      try { fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }); } catch (e) {}
    }
    var ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    if (ref === location.hostname) ref = '';
    push('pageview', null, { ref: newSession ? ref : '', utm_source: q.get('utm_source'), utm_medium: q.get('utm_medium'), utm_campaign: q.get('utm_campaign') });
    // Time on page counts only while the tab is visible.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (lastShow) visibleMs += Date.now() - lastShow; lastShow = 0; leave(); }
      else lastShow = Date.now();
    });
    function leave() {
      var ms = visibleMs + (lastShow ? Date.now() - lastShow : 0);
      visibleMs = 0; if (lastShow) lastShow = Date.now();
      if (ms < 1000) { flush(); return; }
      push('leave', null, { dur: Math.round(ms / 1000) }); flush();
    }
    window.addEventListener('pagehide', function () { if (lastShow) { visibleMs += Date.now() - lastShow; lastShow = 0; } leave(); });
    // Button and link clicks (label only, never what people type).
    document.addEventListener('click', function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest('button,a,[data-track]') : null; if (!el) return;
      var label = (el.getAttribute('data-track') || el.getAttribute('aria-label') || el.innerText || el.textContent || el.id || el.getAttribute('href') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!label || /^(password|email)/i.test(label)) return;
      push('click', label);
    }, true);
    window.imcTrack = function (name) { push('funnel', String(name).slice(0, 60)); };
    setInterval(flush, 15000);
  } catch (e) {}
})();
