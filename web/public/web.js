'use strict';
window.planeDesktop=(()=>{
  let roster={},initial,connected=false,lastAt=0,revision=0;
  const local=(async()=>{
    try{await rememberedPlane.prepare();return await rememberedPlane.cache('dashboard-view')}catch{return null}
  })();
  function display(data,offline=false){
    const time=new Date(data.at).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',timeZone:'Asia/Ho_Chi_Minh'});
    const extra=data.done<data.total?' · '+data.done+'/'+data.total+' dự án đã cập nhật':Date.now()-data.at>180000?' · dữ liệu có thể cũ':'';
    const message=(offline?'Bản lưu trên máy':'Đã kiểm tra')+' · '+time+extra;
    return {issues:data.issues,message,roster:data.roster};
  }
  async function snapshot(url='/api/snapshot'){
    const r=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error(String(r.status));
    const data=await r.json();
    if(!Array.isArray(data.issues)||!data.at||!data.roster)throw Error('snapshot');
    revision=data.revision||0;
    if(data.at!==lastAt){
      lastAt=data.at;
      void local.then(c=>c?.write(data)).catch(()=>{});
    }
    return display(data);
  }
  // Fetch concurrently with the rest of the page, even on a new browser.
  let first=snapshot().then(value=>({value}),error=>({error}));
  return {
    profile:async()=>({version:'1.6.9 · Web',configured:connected,roster}),
    setScale:value=>document.documentElement.style.zoom=value/100,
    reportCSS:async()=> (await fetch('/style.css')).text(),
    async connect(){
      try{
        if(!first)first=snapshot().then(value=>({value}),error=>({error}));
        const {value,error}=await first;first=null;
        if(error)throw error;
        initial=value;
      }
      catch(e){
        const cache=await local;
        if(e.message==='403'){await cache?.clear();throw e}
        const data=await cache?.read();
        if(!data?.issues?.length||!data.roster)throw e;
        initial=display(data,true);
      }
      connected=true;roster=initial.roster;
    },
    async plane(){
      if(initial){const result=initial;initial=null;return result}
      try{
        if(!revision)return await snapshot();
        const r=await fetch('/api/snapshot?live=1',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(!r.ok)throw Error(String(r.status));
        const meta=await r.json();
        if(!meta.at||!meta.revision)throw Error('status');
        if(meta.revision===revision)return {unchanged:true,message:display(meta).message};
        return await snapshot('/api/snapshot?v='+encodeURIComponent(meta.revision));
      }catch(e){
        if(e.message==='403'){
          await (await local)?.clear();
          return {issues:[],message:'Không có quyền xem.'};
        }
        return {message:'Đang xem bản lưu. Máy chủ chưa trả dữ liệu mới.'};
      }
    }
  };
})();