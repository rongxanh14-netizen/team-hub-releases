'use strict';
window.planeDesktop=(()=>{
  let token='',roster={},notify;
  async function pages(key,project,receive){
    const seen=new Set(),list=[];
    let cursor=null;
    do{
      if(seen.size>=100||seen.has(cursor))throw Error('pagination');
      seen.add(cursor);
      const r=await fetch('/api/plane',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({action:project?'tasks':'projects',project,cursor})});
      if(!r.ok)throw Error(String(r.status));
      const page=await r.json();
      if(page.roster)receive?.(page.roster);
      list.push(...page.results);
      cursor=page.cursor;
    }while(cursor);
    return list;
  }
  return {
    profile:async()=>({version:'1.6.0 · Web',configured:!!token,roster}),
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
        projects.sort((a,b)=>Number(b.identifier==='MTG')-Number(a.identifier==='MTG'));
        const issues=[];
        let done=0,failed=0;
        for(const project of projects){
          try{
            const batch=await pages(token,project);
            issues.push(...batch);
            notify?.({project:project.id,issues:batch,message:'Đã tải '+(++done)+'/'+projects.length+' dự án'});
          }catch(e){
            if(['401','429'].includes(e.message))throw e;
            failed++;
          }
        }
        return {issues,message:failed?'Không tải được '+failed+'/'+projects.length+' dự án.':''};
      }catch(e){
        if(e.message==='401'||e.message==='403')return {issues:[],message:'Kiểm tra khóa và quyền Plane trong Cài đặt.'};
        return {message:e.message==='429'?'Plane đang giới hạn yêu cầu. Thử lại sau một phút.':'Chưa đồng bộ được Plane. Bấm ↻ để thử lại.'};
      }
    }
  };
})();