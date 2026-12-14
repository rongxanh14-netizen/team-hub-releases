'use strict';
window.planeDesktop=(()=>{
  let validation=0;
  let token='',roster={},notify,first,local,cache,people;
  async function pageOf(key,project,cursor,action=project?'tasks':'projects',compact=false,preview=false){
    const r=await fetch('/api/plane',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
      signal:AbortSignal.timeout(35000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({action,compact,preview,project,cursor})});
    if(!r.ok)throw Error(String(r.status));
    return r.json();
  }
  async function pages(key,project,receive,action){
    const seen=new Set(),list=[];
    let cursor=null;
    do{
      if(seen.size>=100||seen.has(cursor))throw Error('pagination');
      seen.add(cursor);
      const page=await pageOf(key,project,cursor,action);
      if(page.roster)receive?.(page.roster);
      list.push(...page.results);
      cursor=page.cursor;
    }while(cursor);
    return list;
  }
  return {
    profile:async()=>({version:'1.6.6 · Web',configured:!!token,roster}),
    setScale:value=>document.documentElement.style.zoom=value/100,
    reportCSS:async()=> (await fetch('/style.css')).text(),
    onPlaneProgress:cb=>notify=cb,
    async restore(key){
      try{
        cache=await rememberedPlane.cache(key);
        local=await cache?.read();
      }catch{}
      if(!local?.roster||!local.issues?.length||!(local.validation>Date.now()-900000))return this.connect(key);
      token=key;roster=local.roster;validation=local.validation;
    },
    async connect(key){
      if(!/^plane_api_[a-zA-Z0-9_-]{16,256}$/.test(key))throw Error('401');
      let teams={};
      const directory=pages(key,null,null,'members').then(list=>new Map(list.filter(u=>u.name).map(u=>[u.id,u]))).catch(()=>new Map());
      const projects=await pages(key,null,r=>teams=r);
      if(!projects.length)throw Error('403');
      validation=Date.now();token=key;roster=teams;first=projects;people=directory;local=null;cache=null;
    },
    async plane(){
      if(!token)return {issues:[],message:'Cần kết nối Plane.'};
      try{
        const preview=local?.issues?.length&&validation>Date.now()-900000;
        if(preview)notify?.({snapshot:true,issues:local.issues,message:'Bản lưu trên máy · đang kiểm tra thay đổi…'});
        const directory=people||pages(token,null,null,'members').then(list=>new Map(list.map(u=>[u.id,u]))).catch(()=>new Map());
        const projects=first||await pages(token);
        validation=Date.now();
        first=null;
        if(!cache&&typeof rememberedPlane!=='undefined'){
          try{cache=await rememberedPlane.cache(token);local=await cache?.read()}catch{}
        }
        const valid=new Set(projects.map(p=>p.id));
        const items=new Map((local?.issues||[]).filter(t=>valid.has(t.planeProject)).map(t=>[t.id,t]));
        const stamps={};
        const updated={};
        const snapshot=()=>({at:Date.now(),roster,validation,issues:[...items.values()],stamps,updated});
        let saving=Promise.resolve(),timer;
        const save=()=>{
          if(!cache)return;
          saving=saving.then(()=>cache.write(snapshot())).catch(()=>{});
        };
        const schedule=()=>{if(cache&&!timer)timer=setTimeout(()=>{timer=null;save()},1800)};
        if(items.size||preview)notify?.({snapshot:true,issues:[...items.values()],message:'Bản lưu trên máy · đang kiểm tra thay đổi…'});
        people=null;
        const covered=new Set([...items.values()].map(t=>t.planeProject));

        // Start with a cross-section of Plane's project order, so related projects don't block the whole view.
        const groups=Array.from({length:4},(_,i)=>projects.slice(Math.floor(i*projects.length/4),Math.floor((i+1)*projects.length/4)));
        const ordered=[];
        for(let i=0;i<Math.ceil(projects.length/4);i++)for(const group of groups)if(group[i])ordered.push(group[i]);
        ordered.sort((a,b)=>Number(covered.has(a.id))-Number(covered.has(b.id)));
        const queue=ordered.map(project=>{
          const id=project.id;
          const check=typeof local?.stamps?.[id]==='string'&&local.updated?.[id]>Date.now()-86400000;
          if(check){stamps[id]=local.stamps[id];updated[id]=local.updated[id]}
          return {project,quick:!check&&!covered.has(id),cursor:null,seen:new Set(),retry:0,check,marks:[],ids:new Set()};
        });
        let started=0,failed=0,stop=false,resume=0;
        let finished=0;
        const progress=(batch=[],extra='',removed=[])=>notify?.({issues:batch,removed,message:
          extra||(started<projects.length?'Task gần đây · '+started+'/'+projects.length+' dự án':'Đồng bộ lịch sử · '+finished+'/'+projects.length+' dự án xong')});
        function prune(id,keep){
          const removed=[];
          for(const [key,t] of items)if(t.planeProject===id&&!keep.has(key)){items.delete(key);removed.push(key)}
          if(removed.length)progress([], '',removed);
        }
        async function worker(){
          while(queue.length&&!stop){
            if(Date.now()<resume){
              await new Promise(resolve=>setTimeout(resolve,resume-Date.now()));
              continue;
            }
            const job=queue.shift(),{project,cursor,seen,check}=job,id=project.id;
            let page;
            try{
              page=await pageOf(token,project,cursor,check?'stamps':'tasks',true,job.quick);
              if(!check&&page.results.length){
                const members=await directory;
                if(!members.size&&page.results.some(t=>t.owners?.length||t.creator)){
                  page=await pageOf(token,project,cursor,'tasks',false,job.quick);
                }else{
                  const person=u=>members.get(u?.id)||u;
                  for(const t of page.results){
                    if(t.owners)t.owners=t.owners.map(person);
                    t.creator=person(t.creator);
                  }
                }
              }
            }
            catch(e){
              if(e.message==='401'){stop=true;return}
              if(e.message==='429'&&job.retry++<2){
                resume=Date.now()+61000;
                queue.unshift(job);
                progress([],'Plane giới hạn yêu cầu · tự tiếp tục sau 1 phút');
              }else if(e.message==='403'){
                prune(id,new Set());delete stamps[id];failed++;
              }else if(job.retry++<1)queue.push(job);
              else failed++;
              continue;
            }
            if(stop)return;
            if(!cursor&&!job.reloading)started++;
            seen.add(cursor);
            job.marks.push(...(page.stamps||[]));
            if(!check){
              const batch=page.results;
              for(const t of batch){
                items.set(t.id,t);job.ids.add(t.id);
              }
              progress(batch);schedule();
            }
            if(page.cursor&&job.quick){
              // A Plane cursor belongs to a single page size. Restart the full pass only after all previews.
              queue.push({project,quick:false,seen:new Set(),retry:0,check:false,marks:[],ids:new Set(),reloading:true});
            }else if(page.cursor){
              if(seen.size>=100||seen.has(page.cursor))failed++;
              else queue.push({...job,cursor:page.cursor,retry:0});
            }else{
              const signature=job.marks.sort().join('|');
              if(check){
                if(signature!==stamps[id]){
                  delete stamps[id];
                  queue.unshift({project,seen:new Set(),retry:0,check:false,marks:[],ids:new Set(),reloading:true});
                }else finished++;
                progress();
              }else{
                finished++;prune(id,job.ids);
                stamps[id]=signature;updated[id]=Date.now();
              }
            }
          }
        }
        await Promise.all(Array.from({length:4},worker));
        clearTimeout(timer);
        if(stop){await saving;throw Error('401')}
        local=snapshot();save();
        return {issues:local.issues,message:failed?'Chưa tải đủ '+failed+'/'+projects.length+' dự án. Bấm ↻ để thử lại.':''};
      }catch(e){
        if(e.message==='401'||e.message==='403'){
          local=null;validation=0;await cache?.clear().catch(()=>{});
          return {issues:[],message:'Kiểm tra khóa và quyền Plane trong Cài đặt.'};
        }
        return {message:e.message==='429'?'Plane đang giới hạn yêu cầu. Thử lại sau một phút.':'Chưa đồng bộ được Plane. Bấm ↻ để thử lại.'};
      }
    }
  };
})();
