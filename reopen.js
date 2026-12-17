/*
 * CK Stock Check · IST · REOPEN a Done IST · reopen.js · v1.0 · 17 Dec 2026
 * Loaded by the 2 loader lines at the end of ist.js. Talks to IstReopen.gs (call istReopen).
 *
 * A Done IST card gets "↺ Reopen · add a piece" (tap twice). The server sets it back to OPEN,
 * moves its old bill number into the Note column and clears the bill boxes. The IST then shows
 * under Yours / Team: tap it → "+ piece" → scan → then "Add bill no." closes it again.
 * Undo: delete the 2 loader lines at the end of ist.js. Nothing in the sheet is deleted.
 */
(function () {
  if (window.__reopenLoaded) return; window.__reopenLoaded = true;
  var $ = function (id) { return document.getElementById(id); };
  var ARM = { id: '', at: 0 }, BUSY = '';

  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function pin() { try { if (window.__ckPin && window.__ckPin()) return window.__ckPin(); } catch (e) {} return ls('ck_stock_pin'); }
  function me() { return ls('ck_ist_me'); }
  function call(fn, args) {
    if (window.__ckLive && window.__ckLive.call) return window.__ckLive.call(fn, args).then(function (j) { return j.result; });
    return new Promise(function (ok, no) { var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no); r[fn].apply(r, args); });
  }

  var css = document.createElement('style');
  css.textContent =
    '#vIst .reo{display:inline-block;border:0;border-radius:999px;background:rgba(255,255,255,.85);box-shadow:inset 0 0 0 .5px rgba(22,21,20,.14);color:var(--ink);font:inherit;font-size:13px;font-weight:600;padding:9px 14px;margin-top:10px;cursor:pointer;touch-action:manipulation}' +
    '#vIst .reo.arm{background:var(--bad-bg);color:var(--bad);box-shadow:none}' +
    '#vIst .reo[disabled]{opacity:.5}' +
    '#vIst .reo:active{transform:scale(.97)}';
  document.head.appendChild(css);

  function label(id) {
    if (BUSY === id) return 'Reopening…';
    if (ARM.id === id && Date.now() - ARM.at < 5000) return 'Tap again to reopen';
    return '↺ Reopen · add a piece';
  }
  /** add the button to every Done card (ist.js redraws often, so this runs after each redraw) */
  function mark() {
    var root = $('vIst'); if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('.tk'), function (card) {
      var tag = card.querySelector('.tag2'), num = card.querySelector('.num');
      var id = num ? String(num.textContent || '').trim() : '';
      var done = tag && /^Done$/.test(String(tag.textContent || '').trim()) && /^IST-\d+$/.test(id);
      var b = card.querySelector('.reo');
      if (!done) { if (b) b.parentNode.removeChild(b); return; }
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'reo'; card.insertBefore(b, num); }
      b.setAttribute('data-reo', id);
      var t = label(id), cls = 'reo' + (ARM.id === id && Date.now() - ARM.at < 5000 ? ' arm' : '');
      if (b.textContent !== t) b.textContent = t;
      if (b.className !== cls) b.className = cls;
      b.disabled = BUSY === id;
    });
  }
  var q = false;
  function soon() { if (q) return; q = true; requestAnimationFrame(function () { q = false; mark(); }); }

  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#vIst .reo') : null; if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute('data-reo'); if (!id || BUSY) return;
    if (!(ARM.id === id && Date.now() - ARM.at < 5000)) { ARM = { id: id, at: Date.now() }; mark(); setTimeout(mark, 5100); return; }
    ARM = { id: '', at: 0 };
    if (!me()) return toast('Tap your name at the top of IST first');
    var p = pin(); if (!p) return toast('Open Stock Check with the store PIN first');
    BUSY = id; mark();
    call('istReopen', [p, { id: id, by: me() }]).then(function (r) {
      BUSY = '';
      if (!r || !r.ok) {
        var m = (r && (r.error || r.message)) || 'Not reopened.';
        if (/unknown call/i.test(m)) m = 'Reopen is not switched on yet (IstReopen.gs + new deployment).';
        toast('⚠ ' + m); return mark();
      }
      toast('✓ ' + id + ' reopened · tap it above → + piece');
      refresh();
    }, function () { BUSY = ''; mark(); toast('⚠ No signal · not reopened, try again'); });
  }, true);

  /** make ist.js read the sheet again (tapping its own tab = draw + load) */
  function refresh() {
    var tb = document.querySelector('#seg [data-v=vIst]'); if (tb) tb.click();
    setTimeout(function () { if (tb) tb.click(); }, 2500);
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function toast(text) {
    var el = $('reoToast');
    if (!el) { el = document.createElement('div'); el.id = 'reoToast'; el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));width:min(92%,440px);box-sizing:border-box;z-index:30;padding:13px 18px;border-radius:22px;font-size:13px;line-height:1.4;background:rgba(22,21,20,.92);color:#fff;text-align:center;pointer-events:none;transition:opacity .2s'; document.body.appendChild(el); }
    el.textContent = text; el.style.opacity = '1'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.opacity = '0'; }, 4500);
  }

  var tries = 0;
  (function wait() {
    var root = $('vIst');
    if (!root) { if (tries++ < 120) setTimeout(wait, 150); return; }
    try { new MutationObserver(soon).observe(root, { childList: true, subtree: true }); } catch (e) {}
    mark();
  })();
})();
