'use strict';
const christmasMusic=(()=>{
  const audio=document.getElementById('christmasMusic');
  const controls=[document.getElementById('musicToggle'),document.getElementById('christmasTree')];
  const key='plane-christmas-music';
  let enabled=localStorage.getItem(key)!=='off',active=false,attempt=0;
  audio.volume=0.35;
  function paint(){
    const playing=!audio.paused&&!audio.ended;
    const label=(playing?'Tắt':'Bật')+' nhạc Giáng sinh';
    for(const control of controls){
      control.title=label;
      control.setAttribute('aria-label',label);
      control.setAttribute('aria-pressed',String(playing));
    }
    controls[0].textContent=playing?'♫ Nhạc':'♫ Tắt';
  }
  function sync(theme){
    active=theme==='christmas';
    const id=++attempt;
    if(!active||!enabled)audio.pause();
    else if(audio.paused)audio.play().catch(()=>{
      if(id!==attempt)return;
      paint();
      controls[0].textContent='♫ Phát';
      if(audio.error)controls[0].title='Không thể phát nhạc. Nhấn để thử lại.';
    });
    paint();
  }
  for(const button of controls)button.addEventListener('click',()=>{
    if(!active)return;
    enabled=audio.paused;
    localStorage.setItem(key,enabled?'on':'off');
    if(enabled&&audio.error)audio.load();
    sync('christmas');
  });
  for(const event of ['playing','pause','ended'])audio.addEventListener(event,paint);
  return {sync};
})();
