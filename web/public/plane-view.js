'use strict';
const planeView = (() => {
  let rows=[], message='', pending, fetched=0, version=0;
  const canonical=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  function mapPeople(items, roster) {
    const names=new Map(), planeIds=new Map();
    for(const [id,name] of Object.values(roster).flat()){
      const k=canonical(name);
      names.set(k,names.has(k)?null:id);
    }
    for(const t of items)for(const u of [...t.owners,t.creator].filter(Boolean)){
      const k=canonical(u.name);
      if(!planeIds.has(k))planeIds.set(k,u.id);
      else if(planeIds.get(k)!==u.id)planeIds.set(k,null);
    }
    function user(u){
      if(!u)return null;
      const k=canonical(u.name);
      return {accountId:(planeIds.get(k)&&names.get(k))||'plane:'+u.id,displayName:u.name,picture:u.picture};
    }
    return items.map(t=>({...t,epic:{key:t.planeProject,name:t.project.name},people:t.owners.map(user),reporter:user(t.creator)}));
  }
  function scoped(items,view,byId,start,end) {
    const list=[];
    for(const t of items){
      if(view.unscheduled&&view.page==='calendar'?!!t.duedate:!(t.duedate>=start&&t.duedate<=end))continue;
      const candidates=t.people.filter(p=>view.team==='Plane'||(view.team==='Planner'&&view.page==='calendar')||byId.get(p.accountId)===view.team);
      const assignee=candidates.find(p=>view.member.includes(p.accountId))||candidates[0]||t.people[0]||null;
      list.push({...t,assignee});
    }
    return list;
  }
  function prepare(){
    const all=state.team==='Plane';
    if(state.page==='settings')return;
    const list=scoped(rows,state,teamByAccount,...range());
    if(all){
      const people=new Map();
      for(const task of list)for(const p of task.people)people.set(p.accountId,p.displayName);
      teamRoster.Plane=[...people];
    }
    state.visibleIssues=list;
    document.getElementById('planeInfo').textContent=message|| (fetched?'Plane · '+list.filter(inTeamScope).length+' task · '+new Date(fetched).toLocaleTimeString('vi-VN'):'Đang tải Plane…');
    if(!pending&&!fetched&&!message)void refresh();
  }
  async function refresh(force=false){
    if(!window.planeDesktop?.plane||state.project!=='MTG'||!state.connection||pending)return;
    if(!force&&Date.now()-fetched<240000)return;
    const id=++version;
    message='Đang đồng bộ Plane…';
    streaming=true;
    const info=document.getElementById('planeInfo');
    if(info)info.textContent=message;
    pending=Promise.resolve().then(()=>window.planeDesktop.plane('tasks'));
    try{
      const result=await pending;
      if(id!==version)return;
      if(result.issues){
        rows=mapPeople(result.issues,state.teamConfig.teams);
        fetched=Date.now();
      }else if(result.message?.includes('quyền')){rows=[];fetched=0;}
      message=result.message||'';
    }catch{message='Chưa cập nhật được Plane. Bấm đồng bộ để thử lại.';}
    finally{
      if(id===version){
        pending=null;streaming=false;clearTimeout(timer);timer=null;
        if(['dashboard','calendar'].includes(state.page)){
          autoSyncNeedsRender=true;
          paintAutoSync();
        }
      }
    }
  }
  let streaming=false,timer;
  window.planeDesktop.onPlaneProgress(data=>{
    if(!pending)return;
    const firstBatch=!rows.length;
    if(data.snapshot)rows=[];
    if(data.issues.length||data.removed?.length){
      const incoming=mapPeople(data.issues,state.teamConfig.teams);
      const ids=new Set([...incoming.map(t=>t.id),...(data.removed||[])]);
      rows=rows.filter(t=>!ids.has(t.id)).concat(incoming);
    }
    message=data.message;
    document.getElementById('planeInfo').textContent=message;
    if(state.page!=='settings'&&document.getElementById('notice')&&!document.querySelector('#notice a'))document.getElementById('notice').textContent=message+' · Đang cập nhật dữ liệu.';
    if(!timer&&(data.snapshot||data.issues.length||data.removed?.length))timer=setTimeout(()=>{
      timer=null;
      if(!pending||state.page==='settings')return;
      autoSyncNeedsRender=true;
      paintAutoSync();
    },data.snapshot||firstBatch?0:250);
  });
  function loading(){return streaming}
  function reset(){version++;rows=[];fetched=0;pending=null;message='';}
  const palette=['#00c7e6','#ff7452','#ffc400','#9583ed','#36b37e','#ef77bf','#438ef5','#ff991f'];
  const priorities={urgent:'#ae2e24',high:'#d04437',medium:'#ff942e',low:'#2869ba',none:'#626f86'};

  function projectColor(name){
    let hash=0;
    for(const c of name)hash=(hash*31+c.codePointAt(0))>>>0;
    return palette[hash%palette.length];
  }
  function card(t){
    const compact=state.period!=='week'&&!state.unscheduled;
    const people=t.people||[], owner=t.assignee||people[0];
    const full=people.map(p=>p.displayName).join(', ')||'Chưa giao';
    const short=owner?owner.displayName.trim().split(/\s+/).pop()+(people.length>1?' +'+(people.length-1):''):'Chưa giao';
    const avatar=owner?.picture;
    const code=t.key.replace(/^Plane · /,'');
    const title='<a class="task-card-title" href="'+esc(t.url)+'" target="_blank" rel="noopener" title="Mở trên Plane · '+esc(code)+'">'+esc(t.summary)+'</a>';
    const reporter=t.reporter?.displayName||'Không rõ người tạo';
    const meta='<div class="task-card-meta"><a class="task-key-link" data-plane-view="'+esc(t.id)+'" href="'+esc(t.url)+'" title="Xem chi tiết '+esc(t.key)+'" target="_blank" rel="noopener"><svg width="10" height="10" viewBox="0 0 12 12" aria-label="Plane"><path fill="currentColor" d="M1 1h10L1 11zm5 9 5-5v5z"/></svg> '+esc(code)+'</a><span class="task-reporter" title="Người tạo: '+esc(reporter)+'"><span aria-hidden="true">♟</span> '+esc(reporter)+'</span></div>';
    const field=()=> ' type="button" disabled';
    const assignee='<button class="task-assignee-chip"'+field('assignee','Người thực hiện: '+full)+' style="--person-color:'+personColor(owner?.accountId)+'" title="Người thực hiện: '+esc(full)+'"><span class="task-avatar">'+(avatar?'<img src="'+esc(avatar)+'" alt="'+esc(owner.displayName)+'" referrerpolicy="no-referrer" loading="lazy">':esc(initials(owner?.displayName)))+'</span><span>'+esc(compact?full:short)+'</span></button>';
    const article='<article class="calendar-task-card" data-card="'+esc(t.key)+'" aria-label="'+esc(t.key)+'">';
    const start=videoStartDate(t);
    const row='<div data-plane-id="'+esc(t.id)+'" class="calendar-task-row plane-row'+(compact?' compact-task-row':'')+'">';
    if(compact)return row+article+title+meta+start+assignee+'</article></div>';
    const level=String(t.priority?.name||'none').toLowerCase();
    const priority=level==='none'?'None':level.toUpperCase();
    const priorityColor=priorities[level]||priorities.none;
    const project=t.project.name.trim();
    const statusName=t.status?.original||t.status?.name||'Không rõ';
    const labels=t.labels.map(l=>'<button class="task-label-chip"'+field('labels','Phân loại: '+l)+' style="'+labelPaint(l)+'">'+esc(l)+'</button>').join('');
    return row+article+
      '<div class="task-card-top"><button class="task-priority plane-tint"'+field('priority','Ưu tiên: '+priority)+' style="--plane-color:'+priorityColor+';--priority-ink:'+(level==='medium'?'#101114':'#fff')+'">'+esc(priority)+'</button>'+title+'</div>'+meta+
      '<div class="task-card-chips"><button class="task-status-chip plane-tint"'+field('status','Trạng thái: '+statusName)+' style="--plane-color:'+statusColor(t.status)+'">'+esc(statusName)+'</button>'+
      '<a class="task-epic-chip plane-tint" style="--plane-color:'+projectColor(project)+'" href="https://pm.growx.vn/mtg/projects/'+encodeURIComponent(t.planeProject)+'/issues/" target="_blank" rel="noopener" title="Dự án Plane: '+esc(project)+'"><i></i>'+esc(project)+'</a></div>'+
      '<div class="task-card-labels"><div class="task-label-heading"><span>Phân loại:</span>'+start+'</div>'+labels+'</div></article>'+assignee+'</div>';
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[data-plane-view]');
    if(!link||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const task=rows.find(row=>row.id===link.dataset.planeView);
    if(!task)return;
    event.preventDefault();
    const date=value=>value?value.slice(0,10).split('-').reverse().join('/'):'Chưa đặt';
    const fields=[
      ['Dự án',task.project.name],
      ['Trạng thái',task.status.original||task.status.name],
      ['Ưu tiên',task.priority.name],
      ['Người thực hiện',task.people.map(p=>p.displayName).join(', ')||'Chưa giao'],
      ['Người tạo',task.reporter?.displayName],
      ['Ngày bắt đầu',date(task.startDate)],
      ['Hạn hoàn thành',date(task.duedate)],
      ['Nhãn',task.labels.join(' · ')]
    ];
    const dialog=document.getElementById('detail');
    document.getElementById('detailContent').innerHTML=
      '<div class="dialog-top"><span class="view-only">Chỉ xem</span><button type="button" aria-label="Đóng" autofocus>×</button></div>'+
      '<a target="_blank" rel="noopener" href="'+esc(task.url)+'">'+esc(task.key)+' ↗</a>'+
      '<h2 id="detailTitle">'+esc(task.summary)+'</h2><dl class="view-fields">'+
      fields.map(([name,value])=>'<dt>'+name+'</dt><dd>'+esc(value||'—')+'</dd>').join('')+'</dl>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.showModal();
  });
  function assignmentTeams(view){
    if(!view.team||view.team==='Plane')return [];
    if(view.team==='Planner'&&view.page==='calendar'&&view.unscheduled)return ['Design','Video'];
    return [view.team];
  }
  function allowedMember(view,team){
    const teams=assignmentTeams(view);
    return !teams.length||teams.includes(team);
  }
  return {chartRows:()=>rows,loading,allowedMember,prepare,refresh,reset,card,mapPeople,scoped};
})();
