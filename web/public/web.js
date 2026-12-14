'use strict';
window.planeDesktop=(()=>{
  let token='',roster={},notify;
  async function pageOf(key,project,cursor){
    const r=await fetch('/api/plane',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
      signal:AbortSignal.timeout(35000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({action:project?'tasks':'projects',project,cursor})});
    if(!r.ok)throw Error(String(r.status));
    return r.json();
  }
  async function pages(key,project,receive){
    const seen=new Set(),list=[];
    let cursor=null;
    do{
      if(seen.size>=100||seen.has(cursor))throw Error('pagination');
      seen.add(cursor);
      const page=await pageOf(key,project,cursor);
      if(page.roster)receive?.(page.roster);
      list.push(...page.results);
      cursor=page.cursor;
    }while(cursor);
    return list;
  }
  return {
    profile:async()=>({version:'1.6.2 · Web',configured:!!token,roster}),
    setScale:value=>document.documentElement.style.zoom=value/100,
    reportCSS:async()=> (await fetch('/style.css')).text(),
    onPlaneProgress:cb=>notify=cb,
    async connect(key){
      if(!/^plane_api_[a-zA-Z0-9_-]{16,256}$/.test(key))throw Error('401');
      let teams={};
      const projects=await pages(key,null,r=>teams=r);
      if(!projects.length)throw Error('403');
      token=key;roster=teams;
    },
    async plane(){
      if(!token)return {issues:[],message:'Cần kết nối Plane.'};
      try{
        const projects=await pages(token);
        const queue=projects.map(project=>({project,cursor:null,seen:new Set(),retry:0}));
        const items=new Map();
        let started=0,failed=0,stop=false,resume=0;
        const progress=(batch=[],extra='')=>notify?.({issues:batch,message:
          extra||('Đang tải · '+started+'/'+projects.length+' dự án · '+items.size+' task')});
        async function worker(){
          while(queue.length&&!stop){
            if(Date.now()<resume){
              await new Promise(resolve=>setTimeout(resolve,resume-Date.now()));
              continue;
            }
            const job=queue.shift(),{project,cursor,seen}=job;
            let page;
            try{page=await pageOf(token,project,cursor)}
            catch(e){
              if(e.message==='401'){stop=true;return}
              if(e.message==='429'&&job.retry++<2){
                resume=Date.now()+61000;
                queue.unshift(job);
                progress([],'Plane giới hạn yêu cầu · tự tiếp tục sau 1 phút');
              }else if(e.message!=='403'&&job.retry++<1)queue.push(job);
              else failed++;
              continue;
            }
            if(stop)return;
            if(!cursor)started++;
            seen.add(cursor);
            for(const t of page.results)items.set(t.id,t);
            progress(page.results);
            if(page.cursor){
              if(seen.size>=100||seen.has(page.cursor))failed++;
              else queue.push({project,cursor:page.cursor,seen,retry:0});
            }
          }
        }
        await Promise.all(Array.from({length:3},worker));
        if(stop)throw Error('401');
        return {issues:[...items.values()],message:failed?'Chưa tải đủ '+failed+'/'+projects.length+' dự án. Bấm ↻ để thử lại.':''};
      }catch(e){
        if(e.message==='401'||e.message==='403')return {issues:[],message:'Kiểm tra khóa và quyền Plane trong Cài đặt.'};
        return {message:e.message==='429'?'Plane đang giới hạn yêu cầu. Thử lại sau một phút.':'Chưa đồng bộ được Plane. Bấm ↻ để thử lại.'};
      }
    }
  };
})();