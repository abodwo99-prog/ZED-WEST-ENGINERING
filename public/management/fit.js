/* على الكمبيوتر: حجم الخط والعناصر يتناسب مع عرض الشاشة (الموبايل زي ما هو) */
(function(){
  var h=document.documentElement;
  var st=document.createElement('style');
  st.textContent='html.zfit #homeV,html.zfit #homeV .hell{min-height:calc(100vh/var(--z))!important}'
    +'html.zfit #homeV .hside{height:calc(100vh/var(--z))!important;overflow-y:auto}'
    +'html.zfit body.m-pp #idlg[open],body.m-dd #idlg[open],body.m-lk #idlg[open]{height:calc(100vh/var(--z))!important;max-height:calc(100vh/var(--z))!important}'
    +'html.zfit dialog{max-height:calc(92vh/var(--z))}'
    +'@media print{html{zoom:1!important}}';
  h.appendChild(st);
  function fit(){
    var w=window.innerWidth,z=w>=1000?Math.min(1.35,Math.max(.9,w/1500)):1;
    h.style.setProperty('--z',z);h.style.zoom=z===1?'':z;h.classList.toggle('zfit',z!==1);
  }
  fit();window.addEventListener('resize',fit);
})();
