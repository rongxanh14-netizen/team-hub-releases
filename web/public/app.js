'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const teamRoster={Design:[],Video:[],Planner:[]};
const teams=['Design','Video','Planner','Plane'];teamRoster.Plane=[];
const teamIcons={Plane:'<path d="M3 3h18L3 21zM3 12h9"/>',Design:'<path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-2 2 5 5M4 15l5 5"/>',Video:'<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-4v12l-6-4z"/>',Planner:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>'};
const teamByAccount=new Map(Object.entries(teamRoster).flatMap(([team,people])=>people.map(([id])=>[id,team])));
const pages={calendar:['▦','Calendar'],dashboard:['◷','Dashboard']};
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
let state={page:'dashboard',period:'week',date:new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Ho_Chi_Minh'})),team:'Design',reporter:'',member:[],project:'MTG',epic:'',search:'',issues:[],connection:null,weekend:false,unscheduled:false,loading:false};
function inAppToast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(inAppToast.timer);inAppToast.timer=setTimeout(()=>$('#toast').classList.remove('show'),5500)}
function toast(message){inAppToast(message)}
const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function range(){let a=new Date(state.date),b;if(state.period==='week'){a.setDate(a.getDate()-((a.getDay()+6)%7));b=new Date(a);b.setDate(a.getDate()+6)}else if(state.period==='month'){a.setDate(1);b=new Date(a.getFullYear(),a.getMonth()+1,0)}else{a=new Date(a.getFullYear(),0,1);b=new Date(a.getFullYear(),11,31)}return [ymd(a),ymd(b)]}
function teamOf(t){return teamByAccount.get(t.assignee?.accountId)||'Chưa phân team'}
const done=t=>t.status?.statusCategory?.key==='done';
const overdue=t=>dashboardLate(t,today());
function inTeamScope(t){if(state.team==='Plane')return true;return state.team==='Planner'&&state.page==='calendar'?(teamRoster.Planner||[]).some(([id])=>id===t.reporter?.accountId):(!state.team||teamOf(t)===state.team)}
function filtered(){return (state.visibleIssues||state.issues).filter(t=>inTeamScope(t)&&(!(state.team==='Planner'&&state.page==='calendar'&&state.reporter)||t.reporter?.accountId===state.reporter)&&(!state.member.length||state.member.includes(t.assignee?.accountId))&&(!state.project||t.project?.key===state.project)&&(!state.epic||t.epic?.key===state.epic)&&(!state.search||(t.key+' '+t.summary).toLowerCase().includes(state.search.toLowerCase()))&&(state.page!=='mine'||t.assignee?.accountId===state.connection?.accountId))}
function members(){return [...new Map((state.visibleIssues||state.issues).filter(t=>t.assignee&&inTeamScope(t)&&(!state.project||t.project?.key===state.project)).flatMap(t=>(t.people||[t.assignee]).filter(p=>!t.people||planeView.allowedMember(state,teamByAccount.get(p.accountId))).map(p=>[p.accountId,p]))).values()].sort((a,b)=>a.displayName.localeCompare(b.displayName,'vi'))}
function initials(s){return (s||'?').trim().split(/\s+/).slice(-2).map(x=>x[0]).join('')}
const expandedTeams=new Set(['Design']);
function nav(){
  $('#teamNav').innerHTML=teams.map(t=>`<details class="team-group" data-group="${t}" ${expandedTeams.has(t)?'open':''}><summary title="Team ${t}" aria-label="Team ${t}" class="${state.team===t?'current-team':''}"><svg class="team-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${teamIcons[t]}</svg><span class="nav-label">${t==='Plane'?'Plane · Tất cả':'Team '+t}</span><span class="chevron" aria-hidden="true">›</span></summary><div class="team-children">${['calendar','dashboard'].map(p=>`<button data-team="${t}" data-view="${p}" class="${state.team===t&&state.page===p?'active':''}"><span>${pages[p][0]}</span>${pages[p][1]}</button>`).join('')}</div></details>`).join('');
  $$('[data-group]').forEach(d=>d.ontoggle=()=>{if(d.open)expandedTeams.add(d.dataset.group);else expandedTeams.delete(d.dataset.group)});
  $$('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
  $$('[data-team]').forEach(b=>b.onclick=()=>go(b.dataset.view,b.dataset.team));
}
function go(page,team){const target=['calendar','dashboard'].includes(page)?'team/'+(team||state.team||'Design').toLowerCase()+'/'+page:page;if(location.hash.slice(1)===target)applyRoute();else location.hash=target}
function applyRoute(){
  if(!state.connection&&location.hash!=='#settings'){location.hash='settings';return;}
  const parts=location.hash.slice(1).split('/');
  const team=teams.find(t=>t.toLowerCase()===parts[1]);
  let page=parts[0],selected='';
  if(page==='team'&&team&&['calendar','dashboard'].includes(parts[2])){selected=team;page=parts[2]}
  else if(!['settings'].includes(page)){selected='Design';page=page==='calendar'?'calendar':'dashboard';history.replaceState(null,'','#team/design/'+page)}
  const changed=state.page!==page||state.team!==selected;
  const dashboardEntry=changed&&page==='dashboard'&&state.period!=='week';
  const reload=(state.unscheduled&&page!=='calendar')||dashboardEntry;
  if(dashboardEntry)state.period='week';
  if(selected==='Plane')state.project='MTG';state.page=page;state.team=selected;if(changed){state.reporter='';state.epic='';state.member=[];state.search='';$('#search').value=''}
  if(selected)expandedTeams.add(selected);
  if(reload)state.unscheduled=false;
  nav();render();
}
function controls(){const availableMembers=members(),memberIds=new Set(availableMembers.map(m=>m.accountId));reporterControls();const [a,b]=range();$('#dateLabel').textContent=state.period==='month'?`Tháng ${state.date.getMonth()+1} / ${state.date.getFullYear()}`:state.period==='year'?`Năm ${state.date.getFullYear()}`:`${a.slice(8)}/${a.slice(5,7)} – ${b.slice(8)}/${b.slice(5,7)}/${b.slice(0,4)}`;$$('[data-period]').forEach(b=>b.classList.toggle('active',state.period===b.dataset.period));$('#member').innerHTML='<option value="">Tất cả Assignee</option>'+availableMembers.map(m=>`<option value="${esc(m.accountId)}">${esc(m.displayName)}</option>`).join('');state.member=state.member.filter(id=>memberIds.has(id));$('#member').multiple=true;for(const option of $('#member').options)option.selected=option.value?state.member.includes(option.value):!state.member.length;epicControls();syncFilterButtons()}
const chipColorNames={blue:'#2684ff',dark_blue:'#0052cc',teal:'#00c7e6',dark_teal:'#00a3bf',green:'#57d9a3',dark_green:'#00875a',yellow:'#ffc400',dark_yellow:'#ff991f',orange:'#ff7452',dark_orange:'#de350b',purple:'#8777d9',dark_purple:'#5243aa',grey:'#6b778c',gray:'#6b778c',dark_grey:'#253858','blue-gray':'#6b778c',mediumgray:'#6b778c'};
function chipColor(value,fallback='#8a8f98'){return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:chipColorNames[value]||fallback}
function statusColor(status){return chipColor(status?.statusCategory?.colorName)}
function personColor(id){const ids=[...teamByAccount.keys()];let index=ids.indexOf(id);if(index<0)index=[...String(id||'')].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)%24;return `hsl(${Math.round(index*137.508)%360} 60% 62%)`}
const labelPalette={ADAPT:['#0891B2','#FFFFFF'],ADS:['#E23B3B','#FFFFFF'],ALBUM:['#0D9488','#FFFFFF'],DAILY:['#64748B','#FFFFFF'],KEY:['#E23B3B','#FFFFFF'],GAMECONCEPT:['#8B5CF6','#FFFFFF'],EVENT:['#F59E0B','#3A2A06'],'WEB-LDP':['#2563EB','#FFFFFF']};
const labelKey=l=>String(l).replace(/\s+/g,'').toUpperCase();
function labelPaint(l){const [bg,fg]=labelPalette[labelKey(l)]||['#64748B','#FFFFFF'];return '--plane-color:'+bg+';background:color-mix(in srgb,'+bg+' 18%,var(--s1));color:color-mix(in srgb,'+bg+' 64%,var(--text));border-color:color-mix(in srgb,'+bg+' 65%,var(--line))'}
let inlineEditor=null,inlineBusy=false;
function videoStartDate(t){if(state.team!=='Video')return '';const date=/^\d{4}-\d{2}-\d{2}$/.test(t.startDate||'')?t.startDate.split('-').reverse().join('/'):'Chưa có';return '<span class="task-start-date" title="Ngày bắt đầu trên ' + 'Plane' + '">Bắt đầu: <b>'+esc(date)+'</b></span>'}
function yearCalendar(tasks){return yearWorkloadChart(tasks);}
function closeInline(){const old=inlineEditor;old?.button.setAttribute('aria-expanded','false');inlineEditor=null;const menu=old?.menu||$('#cardDropdown');if(menu){menu.removeAttribute('id');menu.inert=true;menu.setAttribute('aria-hidden','true');menu.classList.add('dropdown-closing');if(matchMedia('(prefers-reduced-motion: reduce)').matches)menu.remove();else setTimeout(()=>menu.remove(),140)}$$('[data-inline]').forEach(e=>e.setAttribute('aria-expanded','false'));return old}
function cardFor(key){return $$('[data-card]').find(e=>e.dataset.card===key)}
function positionDropdown(){if(!inlineEditor)return;const {button,menu}=inlineEditor;if(!button.isConnected){closeInline();return}const z=window.planeDesktop?.setScale?1:(prefs.scale||100)/100,rect=button.getBoundingClientRect(),r={left:rect.left/z,top:rect.top/z,bottom:rect.bottom/z,width:rect.width/z};if(['projectFilter','scaleFilter'].includes(button.id))menu.style.width=r.width+'px';const h=menu.offsetHeight,w=menu.offsetWidth;menu.style.left=Math.max(8,Math.min(r.left,innerWidth/z-w-8))+'px';const below=r.bottom+6+h<=innerHeight/z-8;menu.style.transformOrigin=below?'top center':'bottom center';menu.style.top=(below?r.bottom+6:Math.max(8,r.top-h-6))+'px'}
function showInlineError(card,message){const menu=$('#cardDropdown');if(!menu){toast(message);return}let e=menu.querySelector('.inline-error');if(!e){e=document.createElement('p');e.className='inline-error';e.setAttribute('role','alert');menu.append(e)}e.textContent=message;positionDropdown()}
document.addEventListener('pointerdown',e=>{if(inlineEditor&&!inlineEditor.menu.contains(e.target)&&!inlineEditor.button.contains(e.target))closeInline()});
window.addEventListener('resize',positionDropdown);window.addEventListener('scroll',positionDropdown,true);
function calendar(tasks){tasks=tasks.filter(t=>!DailyRules.excluded(t));let [start,end]=range();if(state.period==='year'&&!state.unscheduled)return yearCalendar(tasks);let a=new Date(start+'T12:00:00'),b=new Date(end+'T12:00:00');const days=[];while(a<=b){if(state.weekend||![0,6].includes(a.getDay()))days.push(new Date(a));a.setDate(a.getDate()+1)}return `<div class="calendar-toolbar"><label><input type="checkbox" id="weekend" ${state.weekend?'checked':''}> Hiện T7 & CN</label><label><input type="checkbox" id="unscheduled" ${state.unscheduled?'checked':''}> Task chưa có hạn</label></div>`+(state.unscheduled?unscheduledCards(tasks):`<div class="calendar-wrap"><div class="calendar" style="grid-template-columns:repeat(${state.weekend?7:5},minmax(0,1fr))">${days.map((d,i)=>{const list=tasks.filter(t=>t.duedate===ymd(d));const offset=i===0&&state.period==='month'?((d.getDay()+6)%7)+1:null;return `<div class="day ${ymd(d)===today()?'today':''}" data-drop-date="${ymd(d)}" ${offset?`style="grid-column-start:${offset}"`:''}><div class="day-heading"><span>${d.toLocaleDateString('vi-VN',{weekday:'short',day:'2-digit',month:'2-digit'})}</span><span class="calendar-day-count" aria-label="${list.length} task">${list.length}</span></div>${list.map(calendarCard).join('')}</div>`}).join('')}</div></div>`)}
$$('[data-period]').forEach(b=>b.onclick=()=>{state.period=b.dataset.period;render()});function shift(n){if(state.period==='week')state.date.setDate(state.date.getDate()+7*n);else if(state.period==='month'){state.date.setDate(1);state.date.setMonth(state.date.getMonth()+n)}else state.date.setFullYear(state.date.getFullYear()+n);render()}$('#prev').onclick=()=>shift(-1);$('#next').onclick=()=>shift(1);$('#today').onclick=()=>{state.date=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Ho_Chi_Minh'}));render()};
window.addEventListener('hashchange',applyRoute);
$('#epic').onchange=e=>{state.epic=e.target.value;render()};
function setSearchOpen(open){$('#searchControl').classList.toggle('open',open);$('#searchToggle').setAttribute('aria-expanded',String(open));$('#searchToggle').setAttribute('aria-label',open?'Đóng tìm kiếm':'Mở tìm kiếm');$('#search').inert=!open;$('#search').tabIndex=open?0:-1;if(open)$('#search').focus();else{state.search='';$('#search').value='';render();$('#searchToggle').focus()}}
$('#searchToggle').onclick=()=>setSearchOpen(!$('#searchControl').classList.contains('open'));
$('#search').onkeydown=e=>{if(e.key==='Escape')setSearchOpen(false)};

function reporterControls(){
 const select=document.getElementById('reporter');if(!select)return;
 const roster=teamRoster.Planner||[];
 if(state.reporter&&!roster.some(([id])=>id===state.reporter))state.reporter='';
 select.hidden=state.team!=='Planner'||state.page!=='calendar';
 select.innerHTML='<option value="">Tất cả Reporter</option>'+roster.map(([id,name])=>'<option value="'+esc(id)+'">'+esc(name)+'</option>').join('');select.value=state.reporter||'';
 select.onchange=e=>{state.reporter=e.target.value;render()};
}
function syncFilterButtons(){
for(const id of ['member','epic','reporter']){const select=document.getElementById(id),button=document.getElementById(id+'Filter');if(!button)continue;button.hidden=select.hidden;const label=id==='member'?(state.member.length===0?'Tất cả Assignee':state.member.length===1?select.selectedOptions[0]?.textContent:state.member.length+' Assignee'):(select.selectedOptions[0]?.textContent||select.options[0]?.textContent||'');button.querySelector('span').textContent=label;button.title=label;button.setAttribute('aria-label',select.getAttribute('aria-label')+': '+label)}
}
function openFilterMenu(select,button){
if(inlineBusy)return;if(inlineEditor?.button===button){closeInline();return}closeInline();
const menu=document.createElement('div');menu.id='cardDropdown';menu.className='card-dropdown filter-dropdown'+(button.id==='scaleFilter'?' scale-dropdown':'');menu.setAttribute('role','dialog');menu.setAttribute('aria-label','Lọc '+select.getAttribute('aria-label'));
const multi=select.id==='member';if(multi)menu.classList.add('member-multi-dropdown');const heading=document.createElement('div');heading.className='dropdown-heading';heading.textContent=multi?'Chọn Assignee':select.selectedOptions[0]?.textContent||select.getAttribute('aria-label');
const list=document.createElement('div');list.className='dropdown-options';list.setAttribute('role','menu');menu.append(heading,list);document.body.append(menu);inlineEditor={kind:'filter',button,menu};button.setAttribute('aria-expanded','true');
function populate(){list.replaceChildren();for(const option of [...select.options]){const item=document.createElement('button');item.type='button';item.className='dropdown-option';item.setAttribute('role',multi?'menuitemcheckbox':'menuitemradio');item.setAttribute('aria-checked',String(option.selected));const name=document.createElement('span');name.textContent=option.textContent;const check=document.createElement('span');check.className='dropdown-check';check.textContent=option.selected?'✓':'';item.append(name,check);item.onclick=()=>{if(multi){const index=[...list.children].indexOf(item),scroll=list.scrollTop;state.member=option.value?(state.member.includes(option.value)?state.member.filter(id=>id!==option.value):[...state.member,option.value]):[];render();populate();list.scrollTop=scroll;list.children[index]?.focus();return}select.value=option.value;closeInline();select.dispatchEvent(new Event('change',{bubbles:true}));syncFilterButtons();button.focus()};list.append(item)}if(!list.childElementCount){const empty=document.createElement('p');empty.className='dropdown-empty';empty.textContent='Không tìm thấy kết quả';list.append(empty)}positionDropdown()}
menu.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeInline();button.focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const items=[...list.querySelectorAll('button')],index=items.indexOf(document.activeElement);items[(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}else if(e.key==='Tab'){closeInline()}};populate();list.querySelector('[aria-checked="true"]')?.focus();
}
for(const id of ['member','epic','reporter']){const select=document.getElementById(id);select.classList.add('filter-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');const button=document.createElement('button');button.id=id+'Filter';button.type='button';button.className='filter-trigger';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','cardDropdown');button.innerHTML='<span></span><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>';button.onclick=()=>openFilterMenu(select,button);select.after(button)}

let lastViewMotion='';
function animateViewTransition(){const key=[state.page,state.team,state.period].join(':');if(key===lastViewMotion)return;lastViewMotion=key;if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('#content').animate([{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'})}
const prefs=read('plane-prefs',{theme:'christmas',scale:90});
let autoSyncNeedsRender=false;
const calendarCard=t=>planeView.card(t);
function appearance(){
  christmasMusic.sync(prefs.theme);
  document.body.classList.toggle('christmas',prefs.theme==='christmas');
  document.body.classList.toggle('light',prefs.theme==='light');
  $('#holiday').setAttribute('aria-pressed',String(prefs.theme==='christmas'));
  window.planeDesktop.setScale(prefs.scale);
  localStorage.setItem('plane-prefs',JSON.stringify(prefs));
}
function epicControls(){
  const projects=new Map(state.visibleIssues.map(t=>[t.planeProject,t.project.name]));
  const select=$('#epic');
  select.innerHTML='<option value="">Mọi dự án</option>'+[...projects].sort((a,b)=>a[1].localeCompare(b[1],'vi')).map(([id,name])=>'<option value="'+esc(id)+'">'+esc(name)+'</option>').join('');
  if(!projects.has(state.epic))state.epic='';
  select.value=state.epic;
}
const PlannerEpicChart={
  html(){
    const counts=new Map();
    for(const task of dashboardPeriodTasks(filtered(),...range())){
      const name=task.project.name;
      counts.set(name,(counts.get(name)||0)+1);
    }
    const max=Math.max(1,...counts.values());
    return '<section class="panel"><h2>Công việc theo dự án</h2><div class="project-chart">'+[...counts].sort((a,b)=>b[1]-a[1]).map(([name,n])=>'<div><span>'+esc(name)+'</span><b>'+n+'</b><i style="width:'+(100*n/max)+'%"></i></div>').join('')+'</div></section>';
  }
};
function paintAutoSync(){
  if(!autoSyncNeedsRender||document.hidden||inlineEditor||inlineBusy||$('#detail').open||state.page==='settings'||document.activeElement?.matches('input,textarea,select'))return;
  const scrolls=[$('main'),$('.page'),$('.calendar-wrap')].filter(Boolean).map(el=>[el,el.scrollTop,el.scrollLeft]);
  autoSyncNeedsRender=false;render();
  for(const [el,y,x] of scrolls){const item=el.isConnected?el:$('.calendar-wrap');if(item){item.scrollTop=y;item.scrollLeft=x;}}
}
function settings(){
  $('#content').innerHTML='<div class="settings-grid"><section class="panel"><h2>Giao diện</h2><label class="field">Chủ đề<select id="theme"><option value="christmas">Giáng sinh</option><option value="dark">Tối</option><option value="light">Sáng</option></select></label><label class="field">Tỷ lệ hiển thị<select id="scale">'+[75,90,100,110,125].map(n=>'<option value="'+n+'">'+n+'%</option>').join('')+'</select></label></section><section class="panel"><h2>Kết nối Plane</h2><p class="hint">pm.growx.vn · MTG · Chỉ xem. Khóa cá nhân đi qua máy chủ Vercel để đọc Plane. Khi tự kết nối, khóa và task được lưu mã hóa trong trình duyệt. Chỉ dùng trên thiết bị cá nhân. Người dùng chung hồ sơ trình duyệt có thể xem dữ liệu.</p><div id="login"></div><p role="status" id="connectionInfo"></p></section></div>';
  $('#login').innerHTML=state.connection?'<button id="disconnect">Ngắt kết nối và quên khóa</button>':'<form id="connect" autocomplete="off"><label class="field">Khóa API Plane<input type="password" id="key" required autocomplete="off" placeholder="plane_api_…"></label><label class="remember"><input type="checkbox" id="remember"> Tự kết nối khi mở web trên trình duyệt này</label><button type="submit">Kết nối Plane</button></form>';
  if(state.connection)$('#disconnect').onclick=async()=>{
    try{await rememberedPlane.clear();location.reload()}
    catch{$('#connectionInfo').textContent='Không thể xóa khóa. Hãy xóa dữ liệu trang trong trình duyệt.'}
  };
  else $('#connect').onsubmit=async e=>{
    e.preventDefault();
    const input=$('#key'),button=$('#connect button'),note=$('#connectionInfo');
    button.disabled=true;note.textContent='Đang kiểm tra…';
    try{
      const key=input.value.trim();input.value='';
      const remember=$('#remember').checked;
      await window.planeDesktop.connect(key);
      try{
        if(remember)await rememberedPlane.save(key);
        else if(savedBefore)await rememberedPlane.clear();
      }catch{toast('Trình duyệt không thể cập nhật khóa đã lưu.')}

      location.hash='team/plane/dashboard';
      await init();
    }catch(err){
      note.textContent=err.message==='429'?'Vui lòng thử lại sau một phút.':['401','403'].includes(err.message)?'Kiểm tra khóa và quyền truy cập MTG.':'Không kết nối được Plane. Thử lại sau.';
    }finally{button.disabled=false}
  };
  $('#theme').value=prefs.theme;
  $('#scale').value=prefs.scale;
  $('#theme').onchange=e=>{prefs.theme=e.target.value;appearance()};
  $('#scale').onchange=e=>{prefs.scale=Number(e.target.value);appearance()};
}
function render(){
  if(inlineEditor?.kind!=='filter')closeInline();
  const p=state.page,settingsPage=p==='settings';
  document.body.classList.toggle('calendar-page',p==='calendar');
  document.body.classList.toggle('dashboard-page',p==='dashboard');
  $('#filters').style.display=settingsPage?'none':'';
  $('#refresh').hidden=settingsPage;
  const team=state.team==='Plane'?'Tất cả':state.team;
  const title=settingsPage?'Cài đặt':pages[p][1];
  $('#breadcrumb').textContent=(settingsPage?'Plane Hub':team)+' / '+title;
  $('#title').textContent=title+' '+team;
  $('#subtitle').textContent=settingsPage?'Tùy chỉnh Plane Hub Beta':p==='calendar'?'Chọn mã task để xem chi tiết.':'Tiến độ và khối lượng công việc theo thời hạn.';
  if(settingsPage){$('#notice').textContent='';settings();return;}
  planeView.prepare();controls();
  const tasks=filtered();
  const missing=state.team!=='Plane'&&!teamRoster[state.team]?.length;
  const notice=$('#notice');
  notice.textContent=missing?'Chưa có danh sách thành viên của team này. ':planeView.loading()?$('#planeInfo').textContent+' · Đang cập nhật dữ liệu.':!tasks.length?'Không có task khớp khoảng ngày và bộ lọc hiện tại. ':'';
  if((missing||!tasks.length)&&state.team!=='Plane'){
    const link=document.createElement('a');
    link.href='#team/plane/'+state.page;
    link.textContent=' Xem Plane · Tất cả';
    notice.append(link);
  }
  $('#content').innerHTML=p==='calendar'?calendar(tasks):weeklyDashboard(tasks);
  if(p==='calendar'){
    
    if($('#weekend'))$('#weekend').onchange=e=>{state.weekend=e.target.checked;render()};
    if($('#unscheduled'))$('#unscheduled').onchange=e=>{state.unscheduled=e.target.checked;render()};
    for(const img of $$('.task-avatar img'))img.onerror=()=>{img.parentElement.textContent=initials(img.alt)};
  }
  animateDashboard();bindDashboardDrilldown();animateViewTransition();
}
async function init(){
  appearance();
  const {roster,version,configured}=await window.planeDesktop.profile();
  $('#version').textContent='v'+version;
  const groups={};
  for(const team of ['Design','Video','Planner']){
    groups[team]=teamRoster[team]=(roster[team]||[]).map((name,i)=>[team+'-'+i,name]);
    for(const [id] of groups[team])teamByAccount.set(id,team);
  }
  state.teamConfig={teams:groups};state.connection=configured;
  $('#refresh').hidden=!configured;
  if(!configured)location.hash='settings';
  else if(!teamByAccount.size)location.hash='team/plane/dashboard';
  applyRoute();
}
$('#settingsNav').onclick=()=>go('settings');
$('#holiday').onclick=()=>{prefs.theme=prefs.theme==='christmas'?'dark':'christmas';appearance();if($('#theme'))$('#theme').value=prefs.theme;};
$('#refresh').onclick=()=>planeView.refresh(true);
$('#search').oninput=e=>{state.search=e.target.value;render()};
$('#member').onchange=e=>{state.member=[...e.target.selectedOptions].map(o=>o.value).filter(Boolean);render()};
$('#detail').addEventListener('close',paintAutoSync);
document.addEventListener('visibilitychange',paintAutoSync);
setInterval(paintAutoSync,2000);
setInterval(()=>{if(!inlineBusy&&state.connection&&!$('#detail').open)void planeView.refresh();},300000);
let savedBefore=false;
async function boot(){
  let failure='';
  try{
    const key=await rememberedPlane.load();
    if(key){
      savedBefore=true;
      $('#notice').textContent='Đang tự kết nối Plane…';
      await window.planeDesktop.restore(key);
      if(!location.hash||location.hash==='#settings')location.hash='team/plane/dashboard';
    }
  }catch{
    if(savedBefore)failure='Không tự kết nối được. Kiểm tra mạng hoặc nhập lại khóa.';
  }
  await init();
  if(failure&&$('#connectionInfo')){
    $('#connectionInfo').textContent=failure;
    const forget=document.createElement('button');
    forget.textContent='Quên khóa đã lưu';
    forget.onclick=async()=>{await rememberedPlane.clear();location.reload()};
    $('#login').append(forget);
  }
}
boot().catch(e=>{$('#notice').textContent='Không thể khởi động Plane Hub. '+e.message;});


