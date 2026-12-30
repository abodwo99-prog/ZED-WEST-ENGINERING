/* زرار التبديل بين ثيم الداشبورد الأصلي وثيم النظام (الاختيار بيتحفظ على الجهاز) */
(function(){
var KEY='zw_mgmt_skin',sys=false;try{sys=localStorage.getItem(KEY)==='system'}catch(e){}
var h=document.documentElement;if(sys){h.setAttribute('data-skin','zw');h.removeAttribute('data-tone')}
function mk(){var b=document.createElement('button');b.type='button';b.className='skinb';b.setAttribute('data-no-i18n','');b.title='Theme / الثيم';b.setAttribute('aria-label','Theme / الثيم');
  b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>';
  b.onclick=function(){try{localStorage.setItem(KEY,sys?'original':'system');sessionStorage.setItem('zw_keep','1')}catch(e){return}location.reload()};
  return b}
function add(){[['.htop','.hdate'],['.wsbar','#wsPg'],['#f',null]].forEach(function(c){var box=document.querySelector(c[0]);if(!box||box.querySelector('.skinb'))return;
  var b=mk();var ref=c[1]&&box.querySelector(c[1]);if(ref)box.insertBefore(b,ref);else box.appendChild(b)});var sd=document.getElementById('side');if(sd){var w=sd.querySelector('.stg');if(!w){w=document.createElement('div');w.className='stg';sd.insertBefore(w,sd.firstChild)}if(!w.querySelector('.skinb')){var x=mk();w.appendChild(x)}}}
document.addEventListener('DOMContentLoaded',function(){add();new MutationObserver(add).observe(document.body,{childList:true,subtree:true})});
})();
