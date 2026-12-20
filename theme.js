/*
 * CK Stock Check · BUBBLE look · theme.js · v1 · 21 Dec 2026
 * LOOK ONLY. Colours, shine and shadows on top of the app — no logic, no sizes, no data changes.
 * Ivory page, soft glossy "bubble" cards, glossy black buttons, one colour per job:
 *   Search = black · Health = forest · IST = clay · Porter = plum
 *   Full set = forest · Potential = ochre · Broken = terracotta · Cut piece = oxblood
 *   EOSS = the real sticker colours: 40% purple · 30% blue · 20% yellow (dark text)
 * Loaded last by index.html. Every rule starts with "html body" so it wins over the tabs' own styles
 * whatever order they load in.
 * UNDO: delete the theme.js part of the ist.js line in index.html (or this file) → the old look comes back.
 */
(function () {
  if (window.__ckTheme) return; window.__ckTheme = 1;
  var P = 'html body ';
  var SHEEN = 'radial-gradient(130% 85% at 28% 0%,rgba(255,255,255,.95) 0%,rgba(255,255,255,.35) 38%,rgba(255,255,255,0) 62%)';
  var BUB = 'background:' + SHEEN + ',linear-gradient(180deg,#f7f4ef 0%,#ebe6de 100%)!important;' +
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.8),inset 0 -8px 16px rgba(170,155,135,.20),0 12px 26px rgba(110,90,65,.14),0 2px 5px rgba(110,90,65,.08)!important;' +
    '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;';
  var BUBS = 'background:' + SHEEN + ',linear-gradient(180deg,#f8f5f0 0%,#e9e3da 100%)!important;' +
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.85),inset 0 -5px 10px rgba(170,155,135,.22),0 6px 14px rgba(110,90,65,.14),0 1px 3px rgba(110,90,65,.08)!important;' +
    '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;';
  var SINK = 'background:linear-gradient(180deg,#e3ddd3 0%,#efebe4 100%)!important;' +
    'box-shadow:inset 0 3px 8px rgba(110,90,65,.16),inset 0 -1px 0 rgba(255,255,255,.9)!important;';
  function COL(a, b, txt) {
    return 'background:radial-gradient(130% 80% at 26% 0%,rgba(255,255,255,.2) 0%,rgba(255,255,255,.05) 38%,rgba(255,255,255,0) 60%),linear-gradient(165deg,' + a + ' 0%,' + b + ' 100%)!important;' +
      'color:' + (txt || '#fff') + '!important;' +
      'box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 1px rgba(255,255,255,.35),inset 0 -8px 18px rgba(0,0,0,.16),0 10px 22px ' + b + '55,0 2px 5px rgba(22,21,20,.12)!important;' +
      '-webkit-backdrop-filter:none!important;backdrop-filter:none!important;';
  }
  function STK(a, b) {            // sticker colours: brighter shine, dark text like the real stickers
    return 'background:radial-gradient(130% 80% at 26% 0%,rgba(255,255,255,.55) 0%,rgba(255,255,255,.12) 38%,rgba(255,255,255,0) 60%),linear-gradient(165deg,' + a + ' 0%,' + b + ' 100%)!important;' +
      'color:#161514!important;' +
      'box-shadow:inset 0 0 0 1px rgba(255,255,255,.5),inset 0 -8px 18px rgba(0,0,0,.10),0 10px 22px ' + b + '66,0 2px 5px rgba(22,21,20,.10)!important;';
  }
  var INK = COL('#34302d', '#0f0e0d'), FOREST = COL('#2f6a4e', '#1a3f2e'), OCHRE = COL('#8a5e10', '#5c3f06'),
      TERRA = COL('#a24a22', '#6e2c12'), OX = COL('#8a3138', '#55181e'), PLUM = COL('#5f2b4c', '#33152a'), CLAY = TERRA;
  var K40 = STK('#a57ee0', '#7d52c4'), K30 = STK('#2fb0ea', '#0f80bf'), K20 = STK('#fbe94a', '#e6cc10');

  var R = [
    // page
    ':root{--paper:#efebe4;--card:#f4f0ea}',
    P + '{background:#efebe4!important}', 'html{background:#efebe4!important}',
    // PIN screen
    P + '.pinbox input.big{' + SINK + '}',
    P + '.pinbox .btn{' + INK + '}',
    // search block
    P + '.sbox{' + SINK + '}', P + '.sbox:focus-within{' + SINK + 'box-shadow:inset 0 3px 8px rgba(110,90,65,.16),0 0 0 2px #161514!important}',
    P + '.kbd{' + BUBS + '}',
    P + '.actions .btn{' + INK + '}', P + '.actions .btn.ghost{' + BUBS + 'color:#161514!important}',
    P + '.btn.ghost:active{color:#161514!important}',
    // status bar on a result: one colour per status, white text
    P + '.banner:before{display:none!important}',
    P + '.banner.b-full{' + FOREST + '}', P + '.banner.b-pot{' + OCHRE + '}', P + '.banner.b-brk{' + TERRA + '}', P + '.banner.b-cut{' + OX + '}',
    P + '.banner.b-other{' + BUB + 'color:#161514!important}', P + '.banner.b-amb{' + OCHRE + '}',
    P + '.banner.b-full .bq *,' + P + '.banner.b-pot .bq *,' + P + '.banner.b-brk .bq *,' + P + '.banner.b-cut .bq *,' + P + '.banner.b-amb .bq *{color:#fff!important;border-color:rgba(255,255,255,.4)!important}',
    // size tiles
    P + '.grid{border-color:transparent!important;gap:6px!important}',
    P + '.tile{' + SINK + '}',
    P + '.tile.zero.core{' + OX + '}', P + '.tile.zero.core .z,' + P + '.tile.zero.core .n,' + P + '.tile.zero.core .c{color:#fff!important}',
    P + '.tile.scan{' + BUBS + 'box-shadow:inset 0 0 0 2px #161514,0 6px 14px rgba(110,90,65,.14)!important}',
    // cards and messages
    P + '.msg{' + BUB + '}', P + '.msg.bad{' + OX + '}', P + '.msg.amb{' + OCHRE + '}', P + '.msg.ok{' + FOREST + '}',
    P + '.match,' + P + '.dcard,' + P + '.cat,' + P + '.bs{' + BUB + '}',
    P + '.leg div{' + BUB + '}', P + '.leg div:before{display:none!important}',
    P + '.leg div.b-full{' + FOREST + '}', P + '.leg div.b-pot{' + OCHRE + '}', P + '.leg div.b-brk{' + TERRA + '}', P + '.leg div.b-cut{' + OX + '}',
    P + '.leg div[class^=b-] b,' + P + '.leg div[class^=b-] span,' + P + '.leg div[class^=b-] small{color:#fff!important}',
    P + '.chip-b{' + BUBS + '}', P + '.chip-b.on{' + INK + '}',
    P + '.pbtn,' + P + '.bs button{' + INK + '}', P + '.pbtn.done,' + P + '.bs button.done{' + FOREST + '}',
    P + '.warn{' + OX + '}',
    // bottom tab bar: one bubble bar, the open tab fills with its colour
    P + '.seg{' + BUB + 'border-top:0!important}',
    P + '.seg button.on{' + INK + '}',
    P + '.seg button.on[data-v=vHealth]{' + FOREST + '}',
    P + '.seg button.on[data-v=vIst]{' + CLAY + '}',
    P + '.seg button.on[data-v=vTrips]{' + PLUM + '}',
    // IST tab
    P + '#vIst .glass,' + P + '#istBar,' + P + '#istToast{' + BUB + '}',
    P + '#vIst .big{' + INK + '}', P + '#vIst .big.alt{' + BUBS + 'color:#161514!important}',
    P + '#vIst .cta,' + P + '#vIst .nact,' + P + '#vIst .manual button{' + INK + '}', P + '#vIst .nact.soft{' + BUBS + 'color:#161514!important}',
    P + '#vIst .who,' + P + '#vIst .chip{' + BUBS + '}', P + '#vIst .chip.on{' + CLAY + '}',
    P + '#vIst .chip.call{' + FOREST + '}',
    P + '#vIst input.f{' + SINK + '}', P + '#vIst input.f:focus{box-shadow:inset 0 3px 8px rgba(110,90,65,.16),0 0 0 2px #161514!important}',
    P + '#vIst .tog{' + SINK + '}', P + '#vIst .tog button.on{' + BUBS + '}',
    P + '.ist-ask{' + INK + '}', P + '.ist-ask.on{' + FOREST + '}', P + '.ist-ask.sw{' + OCHRE + '}',
    P + '#istBar a{' + FOREST + '}', P + '#istBar button,' + P + '#istToast button{' + INK + '}', P + '#istToast button.u{background:none!important;box-shadow:none!important;color:#161514!important}',
    // Porter tab
    P + '#vTrips .gl{' + BUB + '}',
    P + '#vTrips .card.hot{' + BUB + 'box-shadow:inset 0 0 0 2.5px #5f2b4c,0 14px 30px rgba(95,43,76,.22)!important}',
    P + '#vTrips .card.bk{' + BUB + 'box-shadow:inset 0 0 0 2px #2f6a4e,0 12px 26px rgba(110,90,65,.14)!important}',
    P + '#vTrips .cta{' + PLUM + '}', P + '#vTrips .cta.alt{' + BUBS + 'color:#161514!important}', P + '#vTrips .cta.grn{' + FOREST + '}',
    P + '#vTrips .sm{' + INK + '}',
    P + '#vTrips .hd .rf{' + BUBS + '}',
    P + '#vTrips input.f{' + SINK + '}',
    P + '#vTrips .tog,' + P + '#hxSeg{' + SINK + '}', P + '#vTrips .tog button.on,' + P + '#hxSeg button.on{' + BUBS + '}',
    P + '#vTrips .acts .pill{' + BUBS + '}', P + '#vTrips .acts .pill.warn{' + OX + '}',
    P + '#pPlan .chip.on.u{' + PLUM + '}', P + '#pPlan .chip.on.e{' + INK + '}',
    // EOSS: banner on a scan + the sticker list, in the real sticker colours
    P + '.dsc.on,' + P + '.dscp,' + P + '.dsct{' + INK + '}',
    P + '.dsc.kp,' + P + '.dscp.kp,' + P + '.dsct.kp{' + K40 + '}',
    P + '.dsc.kb,' + P + '.dscp.kb,' + P + '.dsct.kb{' + K30 + '}',
    P + '.dsc.ky,' + P + '.dscp.ky,' + P + '.dsct.ky{' + K20 + '}',
    P + '.dsc.fp{' + SINK + '}', P + '.dsc.mx{' + OCHRE + '}',
    P + '.dsc{border-radius:20px!important}',
    P + '.dscl{' + BUBS + '}',
    P + '.dscc button{' + BUBS + '}', P + '.dscc button.on{' + INK + '}',
    P + '.dscv{' + SINK + '}', P + '.dscv button.on{' + BUBS + 'color:#161514!important}',
    P + '.dscz button{' + BUBS + '}', P + '.dscz .lo{' + OCHRE + '}', P + '.dscz .z{' + OX + '}',
    P + '.dsch button{' + BUBS + '}', P + '.dscf{' + BUB + '}'
  ];
  var css = document.createElement('style'); css.id = 'ck-theme';
  css.textContent = R.join('\n');
  function put() { var h = document.head || document.documentElement; if (h) h.appendChild(css); }
  put();
  try { var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', '#efebe4'); } catch (e) {}
})();
