/* ORA Auth FX — sign-in result animations (Verified / Unauthorized).
   Adds NO design/layout changes: everything is injected temporarily and removed afterwards.
   API:
     await OraAuthFx.ok(cardEl, {text:'Verified', hold:1800})   // success: card travels to screen centre, green check
     await OraAuthFx.bad(cardEl, {text:'Unauthorized', sub:'This code is not authorized to sign in'}) // failure: card stays, red X shakes
*/
(function(){
  var PFX='oraFx-';
  var css='\
.'+PFX+'stat{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;opacity:0;pointer-events:none;direction:ltr;text-align:center;z-index:5}\
.'+PFX+'stat svg{width:86px;height:86px;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}\
.'+PFX+'stat b{font:700 17px Montserrat,Tajawal,system-ui,sans-serif;letter-spacing:.3em;text-transform:uppercase}\
.'+PFX+'stat small{font:400 12px Montserrat,Tajawal,system-ui,sans-serif;color:#b0ada6;letter-spacing:.04em;min-height:1em}\
.'+PFX+'ok svg{stroke:#3ddc84;filter:drop-shadow(0 0 14px rgba(61,220,132,.55))}.'+PFX+'ok b{color:#3ddc84}\
.'+PFX+'bad svg{stroke:#ff5d5d;filter:drop-shadow(0 0 14px rgba(255,93,93,.5))}.'+PFX+'bad b{color:#ff6b6b}\
.'+PFX+'stat circle{stroke-dasharray:151;stroke-dashoffset:151}\
.'+PFX+'stat .p{stroke-dasharray:40;stroke-dashoffset:40}\
.'+PFX+'stat .x{stroke-dasharray:26;stroke-dashoffset:26}\
.'+PFX+'scrim{position:fixed;inset:0;background:rgba(10,8,6,.62);opacity:0;pointer-events:none;z-index:2147483000}';
  function inject(){ if(document.getElementById(PFX+'css'))return; var s=document.createElement('style'); s.id=PFX+'css'; s.textContent=css; document.head.appendChild(s); }
  var sleep=function(ms){return new Promise(function(r){setTimeout(r,ms)})};
  var reduce=function(){return window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches};
  var busy=false;
  function svg(kind){
    var ns='http://www.w3.org/2000/svg';
    var h=kind==='ok'
      ?'<circle cx="26" cy="26" r="24"/><path class="p" d="M15 27.5l7.5 7.5L37.5 18.5"/>'
      :'<circle cx="26" cy="26" r="24"/><path class="x" d="M17 17l18 18"/><path class="x" d="M35 17L17 35"/>';
    return '<svg viewBox="0 0 52 52" aria-hidden="true">'+h+'</svg>';
  }
  function build(card,kind,text,sub){
    inject();
    var cs=getComputedStyle(card), restore={pos:card.style.position,z:card.style.zIndex,ov:card.style.overflow};
    if(cs.position==='static')card.style.position='relative';
    card.style.overflow='hidden';
    var kids=Array.prototype.slice.call(card.children).map(function(c){return {el:c,op:c.style.opacity,tr:c.style.transition}});
    var st=document.createElement('div'); st.className=PFX+'stat '+PFX+kind; st.setAttribute('aria-live','polite');
    st.innerHTML=svg(kind)+'<b></b><small></small>'; st.querySelector('b').textContent=text; var sm=st.querySelector('small'); sm.setAttribute('dir','auto'); sm.textContent=sub||'';
    card.appendChild(st);
    return {st:st,kids:kids,restore:restore,cs:cs};
  }
  function fadeKids(o,to,ms){ o.kids.forEach(function(k){k.el.style.transition='opacity '+ms+'ms';k.el.style.opacity=to}) }
  function unfade(o){ o.kids.forEach(function(k){k.el.style.opacity=k.op;k.el.style.transition=k.tr}) }
  function draw(st,kind){
    var a=[],ease='cubic-bezier(.4,0,.2,1)',c=st.querySelector('circle');
    a.push(c.animate([{strokeDashoffset:151},{strokeDashoffset:0}],{duration:450,easing:ease,fill:'forwards'}));
    if(kind==='ok'){ a.push(st.querySelector('.p').animate([{strokeDashoffset:40},{strokeDashoffset:0}],{duration:300,delay:300,easing:ease,fill:'forwards'})); }
    else{ var xs=st.querySelectorAll('.x'); a.push(xs[0].animate([{strokeDashoffset:26},{strokeDashoffset:0}],{duration:300,delay:450,fill:'forwards'})); a.push(xs[1].animate([{strokeDashoffset:26},{strokeDashoffset:0}],{duration:300,delay:670,fill:'forwards'})); }
    return a;
  }
  async function ok(card,opt){
    opt=opt||{}; if(!card||busy||reduce())return; busy=true;
    var text=opt.text||'Verified', hold=opt.hold==null?400:opt.hold;
    var r=card.getBoundingClientRect(), o=build(card,'ok',text,opt.sub), scrim=document.createElement('div'); scrim.className=PFX+'scrim'; document.body.appendChild(scrim);
    card.style.zIndex='2147483001';
    var dx=innerWidth/2-(r.left+r.width/2), dy=innerHeight/2-(r.top+r.height/2), sc=Math.min(1.35,(innerWidth-32)/r.width);
    var T='translate('+dx+'px,'+dy+'px) scale('+sc+')';
    var oldShadow=card.style.boxShadow, oldBorder=card.style.borderColor;
    scrim.animate([{opacity:0},{opacity:1}],{duration:350,fill:'forwards'});
    fadeKids(o,0,250);
    card.style.transition='box-shadow .5s .1s, border-color .4s .1s'; card.style.borderColor='rgba(61,220,132,.7)'; card.style.boxShadow='0 0 0 1px rgba(61,220,132,.45),0 0 90px rgba(61,220,132,.26),0 40px 90px -20px rgba(0,0,0,.75)';
    var travel=card.animate([{transform:'none'},{transform:T}],{duration:800,delay:100,easing:'cubic-bezier(.65,0,.35,1)',fill:'both'});
    await travel.finished;
    o.st.animate([{opacity:0},{opacity:1}],{duration:300,fill:'forwards'}); draw(o.st,'ok');
    await sleep(600+hold);
    var out=card.animate([{transform:T,opacity:1,filter:'blur(0px)'},{transform:'translate('+dx+'px,'+(dy-36)+'px) scale('+(sc*.93)+')',opacity:0,filter:'blur(14px)'}],{duration:450,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
    scrim.animate([{opacity:1},{opacity:0}],{duration:450,fill:'forwards'});
    await out.finished;
    /* the card stays hidden in its final state while the caller continues (show app / redirect). Auto-restore a moment later in case the page stays on the login screen. */
    var cleanup=function cleanup(){ card.getAnimations().forEach(function(a){a.cancel()}); o.st.remove(); scrim.remove(); unfade(o); card.style.zIndex=o.restore.z; card.style.position=o.restore.pos; card.style.boxShadow=oldShadow; card.style.borderColor=oldBorder; card.style.transition=''; card.style.overflow=o.restore.ov; busy=false; };
    scrim.remove(); busy=false; /* the caller continues; the next render replaces the card. cleanup() is optional */
    return cleanup;
  }
  async function bad(card,opt){
    opt=opt||{}; if(!card||busy)return; busy=true;
    var o=build(card,'bad',opt.text||'Unauthorized',opt.sub||''), hold=opt.hold==null?2400:opt.hold;
    var oldShadow=card.style.boxShadow, oldBorder=card.style.borderColor, oldTr=card.style.transition;
    fadeKids(o,0,250);
    card.style.transition='box-shadow .4s, border-color .4s'; card.style.borderColor='rgba(255,93,93,.7)'; card.style.boxShadow='0 0 0 1px rgba(255,93,93,.45),0 0 80px rgba(255,93,93,.22),0 20px 50px -20px rgba(0,0,0,.6)';
    o.st.animate([{opacity:0},{opacity:1}],{duration:350,delay:150,fill:'forwards'});
    if(reduce()){ o.st.querySelectorAll('circle,.x').forEach(function(e){e.style.strokeDashoffset=0}); }
    else{ draw(o.st,'bad'); var ico=o.st.querySelector('svg'); ico.animate([{transform:'translateX(0)'},{transform:'translateX(-11px) rotate(-4deg)'},{transform:'translateX(10px) rotate(4deg)'},{transform:'translateX(-8px) rotate(-3deg)'},{transform:'translateX(6px) rotate(2deg)'},{transform:'translateX(0)'}],{duration:700,delay:1050,easing:'ease-in-out'}); }
    await sleep(hold);
    o.st.animate([{opacity:1},{opacity:0}],{duration:250,fill:'forwards'}); await sleep(250);
    o.st.remove(); unfade(o);
    card.style.boxShadow=oldShadow; card.style.borderColor=oldBorder; card.style.transition=oldTr; card.style.overflow=o.restore.ov; card.style.position=o.restore.pos;
    busy=false;
  }
  window.OraAuthFx={ok:ok,bad:bad};
})();
