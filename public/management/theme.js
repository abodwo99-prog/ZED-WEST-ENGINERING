/* نفس ثيم النظام (dark الافتراضي / light) وبيتقرا من نفس الاختيار المحفوظ */
(function(){if(document.documentElement.getAttribute('data-skin')!=='zw')return;var t='dark';try{t=localStorage.getItem('zw_theme')==='light'?'light':'dark'}catch(e){}document.documentElement.setAttribute('data-theme',t);
var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==='light'?'#f8f3ea':'#0f0d0b';})();
/* ألوان الداشبورد الأصلية مكتوبة جوه الستايل (كحلي/دهبي/أبيض): بنحوّلها لألوان النظام وقت التحميل */
(function () {
  if(document.documentElement.getAttribute('data-skin')!=='zw')return;
  var dark = document.documentElement.getAttribute('data-theme') !== 'light';
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; var M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m, h = 0, s = 0;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return [h, s, l]; }
  var out = function (h, s, l, a) { return 'hsla(' + Math.round(h) + ',' + Math.round(s * 100) + '%,' + Math.round(l * 100) + '%,' + a + ')'; };
  function map(r, g, b, a, kind, onAccent) {
    var c = hsl(r, g, b), h = c[0], s = c[1], l = c[2];
    var navy = h >= 200 && h <= 245 && l < 0.6, gold = h >= 33 && h <= 55 && s > 0.45 && l > 0.3 && l < 0.75;
    if (gold) return out(22, Math.max(s, 0.85), kind === 'text' && !dark ? 0.42 : Math.min(0.66, l + 0.05), a);
    if (kind === 'bg') {
      if (dark && l > 0.8) return s > 0.3 && !(h >= 25 && h <= 60) && !(h >= 200 && h <= 245) ? out(h, 0.3, 0.17, a) : out(26, 0.2, l > 0.97 ? 0.12 : 0.15, a < 1 ? a : 0.82);
      if (navy) return out(24, 0.24, Math.max(0.09, l * 0.75), a);
    } else if (kind === 'border') {
      if (dark && l > 0.6) return 'rgba(255,253,248,.13)';
      if (navy) return out(24, 0.25, dark ? 0.32 : 0.24, a);
    } else if (!onAccent) {
      if (dark && l < 0.55) return (navy || s < 0.3) ? out(34, 0.3, l < 0.3 ? 0.95 : 0.74, a) : out(h, Math.min(1, s + 0.2), 0.72, a);
      if (navy) return out(24, 0.3, Math.max(0.16, l), a);
    }
    return null;
  }
  var RX = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(([^()]+)\)/gi;
  function conv(v, kind, onAccent) {
    return v.replace(RX, function (all, hx, rgb) {
      var p;
      if (hx) { if (hx.length < 6) hx = hx.replace(/./g, '$&$&'); p = [0, 2, 4].map(function (i) { return parseInt(hx.substr(i, 2), 16); }); p.push(hx.length === 8 ? parseInt(hx.substr(6), 16) / 255 : 1); }
      else { p = rgb.split(/[,\s\/]+/).filter(Boolean).map(parseFloat); if (p.length < 4) p.push(1); if (p.some(isNaN)) return all; }
      return map(p[0], p[1], p[2], p[3], kind, onAccent) || all;
    });
  }
  function kindOf(n) { return /^--(sideTx|sideInk|soft|mut|ink|wmc|accT)/.test(n) ? null : /^(color|fill|-webkit-text-fill-color)$/.test(n) ? 'text' : /^border|^outline/.test(n) ? 'border' : /^(background|--)/.test(n) ? 'bg' : null; }
  function rules(list) {
    for (var i = 0; i < list.length; i++) {
      var R = list[i];
      if (R.media && /print/.test(R.media.mediaText)) continue;
      if (R.cssRules && R.cssRules.length) rules(R.cssRules);
      var st = R.style; if (!st || /data-skin=(zw|"zw")|permDlg|opsb|ocUndo/.test(R.selectorText || '')) continue;
      var bg = st.getPropertyValue('background') || st.getPropertyValue('background-image') || st.getPropertyValue('background-color');
      var onAccent = /--(gold|acc1|acc2|g1)\b|#(e3b54a|e5b83b|e9cf73|f2c[0-9a-f]{3}|c9a227)|rgb\((227, 181, 74|229, 184, 59|233, 207, 115)/i.test(bg);
      Array.prototype.slice.call(st).forEach(function (n) {
        var k = kindOf(n), v = st.getPropertyValue(n); if (!k || !v) return;
        var w = conv(v, k, onAccent); if (w !== v) st.setProperty(n, w, st.getPropertyPriority(n));
      });
      // النص المكتوب بلون الكحلي الأصلي (var(--navy)) بيختفي على الخلفية الغامقة
      var tc = st.getPropertyValue('color');
      if (dark && !onAccent && /var\(--navy/.test(tc)) st.setProperty('color', 'var(--ink)', st.getPropertyPriority('color'));
      // ألوان نص خاصة بصفحات معينة (الرئيسية والعقود)
      var tv = dark && !onAccent && /var\(--(hN|hTx|cvInk|cvN|wmc|hMu|cvMut)\b/.exec(st.getPropertyValue('color'));
      if (tv) st.setProperty('color', /Mu/.test(tv[1]) ? 'var(--mut)' : 'var(--ink)', st.getPropertyPriority('color'));
      // اختصارات فيها var() مابتتفكش لخصائص منفصلة
      ['background', 'border', 'border-color', 'border-top', 'border-bottom'].forEach(function (n) {
        var v = st.getPropertyValue(n); if (!v || v.indexOf('var(') < 0) return;
        var w = conv(v, n === 'background' ? 'bg' : 'border'); if (w !== v) st.setProperty(n, w, st.getPropertyPriority(n));
      });
    }
  }
  var done = new WeakSet();
  function run() { Array.prototype.forEach.call(document.styleSheets, function (s) { if (done.has(s) || /theme\.css|fonts\.css/.test(s.href || '')) return; try { rules(s.cssRules); done.add(s); } catch (e) {} }); }
  run(); addEventListener('load', run);
  new MutationObserver(run).observe(document.head, { childList: true });
})();
