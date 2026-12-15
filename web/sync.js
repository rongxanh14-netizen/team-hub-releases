'use strict';
const {createHash}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {put,get}=require('@vercel/blob');
const hash=s=>createHash('sha256').update(s).digest('hex');
const signature=marks=>hash(marks.sort().join('|'));
const pathFor=()=> 'hub/v1-'+hash(process.env.PLANE_VIEW_KEY.trim()).slice(0,24)+'.gz';
async function read(){
  const blob=await get(pathFor(),{access:'private',useCache:false});
  if(!blob)return {data:{projects:{}}};
  const bytes=await new Response(blob.stream).arrayBuffer();
  return {data:JSON.parse(gunzipSync(Buffer.from(bytes)))};
}
async function write({data}){
  // Only the serialized plane-dashboard-sync workflow can write.
  await put(pathFor(),gzipSync(JSON.stringify(data)),{access:'private',contentType:'application/octet-stream',
    addRandomSuffix:false,cacheControlMaxAge:60,allowOverwrite:true});
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function sync(data,request,{budget=210000,maxReads=135}={}){
  const start=Date.now(),deadline=start+budget;
  let reads=0,stopped=false,denied=false,pause=0;
  async function page(action,project,cursor){
    for(let attempt=0;attempt<3;attempt++){
      if(pause>Date.now()&&pause<deadline)await delay(pause-Date.now());
      if(stopped||Date.now()>=deadline||pause>=deadline||reads>=maxReads){stopped=true;throw Error('pause')}
      reads++;
      const r=await request({action,project,cursor,compact:true});
      if(r.status===200)return r.body;
      if(r.status===401){denied=true;stopped=true;throw Error('denied')}
      if(r.status===403)throw Error('forbidden');
      if(r.status===429){pause=Date.now()+61000;continue}
      await delay(500);
    }
    throw Error('upstream');
  }
  async function list(action){
    const out=[],seen=new Set();
    let cursor=null;
    do{
      if(seen.has(cursor)||seen.size>=100)throw Error('pagination');
      seen.add(cursor);
      const r=await page(action,null,cursor);
      out.push(...r.results);cursor=r.cursor;
    }while(cursor);
    return out;
  }
  let projects,members;
  try{
    projects=await list('projects');
    members=new Map((await list('members')).map(u=>[u.id,u]));
    if(!members.size&&projects.length)throw Error('members');
  }catch(e){
    if(denied||e.message==='forbidden'){data.projects={};data.blocked=true;return {blocked:true}}
    throw e;
  }
  data.blocked=false;
  const allowed=new Set(projects.map(p=>p.id));
  for(const id of Object.keys(data.projects))if(!allowed.has(id))delete data.projects[id];
  // Only retries of an incomplete refresh can reuse checks from that refresh.
  if(!data.started||data.started<start-1200000){
    data.started=start;
    for(const entry of Object.values(data.projects))delete entry.checked;
  }
  const queue=[];
  for(const project of projects){
    const entry=data.projects[project.id]??={tasks:[]};
    if(entry.checked>=data.started&&!entry.pending)continue;
    const light=!!entry.sig&&!entry.pending&&entry.full>start-86400000&&entry.name===project.name;
    queue.push({project,entry,light,cursor:entry.pending?.cursor||null,marks:[],seen:new Set()});
  }
  let failures=0;
  async function worker(){
    while(!stopped&&queue.length){
      const job=queue.shift(),{project,entry,light,cursor}=job;
      try{
        if(job.seen.has(cursor)||job.seen.size>=100)throw Error('cursor');
        job.seen.add(cursor);
        const r=await page(light?'stamps':'tasks',project,cursor);
        if(light){
          job.marks.push(...r.stamps);
          if(r.cursor){queue.push({...job,cursor:r.cursor});continue}
          if(signature(job.marks)===entry.sig){entry.checked=Date.now();continue}
          queue.push({project,entry,cursor:null,light:false,seen:new Set()});continue;
        }
        const pending=entry.pending??={tasks:[],marks:[]};
        pending.tasks.push(...r.results);pending.marks.push(...r.stamps);
        pending.cursor=r.cursor;
        if(r.cursor){queue.push({...job,cursor:r.cursor});continue}
        entry.tasks=[...new Map(pending.tasks.map(t=>[t.id,t])).values()];
        entry.sig=signature(pending.marks);entry.checked=entry.full=Date.now();entry.name=project.name;
        delete entry.pending;
      }catch(e){
        if(e.message==='forbidden'){data.projects[project.id]={tasks:[],checked:Date.now()};continue}
        if(e.message==='cursor')delete entry.pending;
        failures++;
      }
    }
  }
  await Promise.all(Array.from({length:4},worker));
  if(denied){data.projects={};data.blocked=true;return {blocked:true}}
  const person=u=>members.get(u?.id)||u;
  for(const e of Object.values(data.projects))for(const t of e.tasks){
    t.owners=t.owners.map(person);t.creator=person(t.creator);
  }
  data.at=Date.now();data.total=projects.length;
  data.done=Object.values(data.projects).filter(e=>e.checked>=data.started&&!e.pending).length;
  if(data.done===data.total){data.complete=data.at;delete data.started}
  return {done:data.done,total:data.total,reads,failures,tasks:Object.values(data.projects).reduce((sum,e)=>sum+e.tasks.length,0)};
}
async function allowed(req){
  try{
    const {jwtVerify,createRemoteJWKSet}=await import('jose');
    const keys=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));
    const {payload:p}=await jwtVerify((req.headers.authorization||'').replace(/^Bearer /,''),keys,{
      issuer:'https://token.actions.githubusercontent.com',audience:'https://team-hub-dashboard-phi.vercel.app',algorithms:['RS256']});
    const repo='rongxanh14-netizen/team-hub-releases';
    return p.repository===repo&&p.ref==='refs/heads/main'&&p.workflow_ref===repo+'/.github/workflows/plane-sync.yml@refs/heads/main'&&['push','schedule','workflow_dispatch'].includes(p.event_name);
  }catch{return false}
}
// Ignore check timestamps, but persist any content, membership or pagination changes.
function fingerprint(data){
  return hash(JSON.stringify([data.blocked,data.total,data.done,Object.entries(data.projects)
    .map(([id,e])=>[id,e.full,e.sig,e.name,e.tasks,e.pending])]));
}
function needsWrite(before,at,data){
  return data.at-at>=4500000||before!==fingerprint(data);
}
const {getCache,waitUntil}=require('@vercel/functions');
function refresh(data,handler){
  return sync(data,async body=>{
    let status;
    return handler({method:'POST',headers:{},body},{setHeader(){},status(code){status=code;return this},json(value){return {status,body:value}}});
  });
}
const active=new Set();
async function publish(cache,key,data){
  const packed=gzipSync(JSON.stringify(data)).toString('base64');
  if(packed.length>1950000)throw Error('cache size');
  await cache.set(key,packed,{ttl:86400});
}
async function live(cache,key,data,handler){
  if(active.has(key))return;
  active.add(key);
  try{
    const now=Date.now(),lock=key+'-lease';
    if(await cache.get(lock)>now)return;
    await cache.set(lock,now+270000,{ttl:270});
    try{
      const copy=structuredClone(data);
      const before=fingerprint(copy);
      const result=await refresh(copy,handler);
      copy.revision=before===fingerprint(copy)?(data.revision||data.at):copy.at;
      await publish(cache,key,copy);
      console.log('Live Plane',result.done,result.total,result.reads,result.failures);
    }finally{
      await cache.set(lock,Math.max(now+60000,Date.now()+10000),{ttl:65});
    }
  }catch(err){console.error('Live refresh failed',err.name)}
  finally{active.delete(key)}
}
function hotKey(){return 'live-'+pathFor().slice(7,-3)}
async function run(req,res,handler){
  if(!await allowed(req))return res.status(403).json({error:'access'});
  let phase='read';
  try{
  const store=await read();
  const before=fingerprint(store.data),at=store.data.at||0;
  phase='refresh';
  const result=await refresh(store.data,handler);
  phase='write';
  if(needsWrite(before,at,store.data))await write(store);
  await publish(getCache(),hotKey(),store.data).catch(()=>{});
  return res.status(result.blocked?503:200).json(result);
  }catch(err){
    const kind=String(err?.constructor?.name||'Error').replace(/[^a-zA-Z]/g,'').slice(0,55);
    const category=/size|large/i.test(err.message)?'size':/overwrite|exist/i.test(err.message)?'overwrite':/token|access|permission/i.test(err.message)?'permission':/fetch|network/i.test(err.message)?'network':'unknown';
    console.error('Snapshot sync',phase,kind,category);
    return res.status(phase==='write'?507:phase==='read'?503:502).json({phase,kind});
  }
}
async function serve(res,roster,req,handler){
  const cache=getCache(),key=hotKey();
  const packed=await cache.get(key).catch(()=>null);
  const data=packed?JSON.parse(gunzipSync(Buffer.from(packed,'base64'))):(await read()).data;
  const status=new URL(req.url||'/', 'https://localhost').searchParams.get('live')==='1';
  if(!data.blocked&&(!data.at||Date.now()-data.at>=10000))waitUntil(live(cache,key,data,handler));
  if(data.blocked)return res.status(403).json({error:"access"});
  if(!data.at||Date.now()-data.at>86400000)return res.status(503).json({error:'unavailable'});
  const meta={at:data.at,done:data.done,total:data.total,complete:data.complete,revision:data.revision||data.at};
  if(status){
    res.setHeader('Vercel-CDN-Cache-Control','public,s-maxage=8');
    return res.status(200).json(meta);
  }
  const issues=Object.values(data.projects).flatMap(e=>e.full?e.tasks:[]);
  if(!issues.length&&data.done!==data.total)return res.status(503).json({error:'pending'});
  if(data.done<data.total)res.setHeader('Vercel-CDN-Cache-Control','public,s-maxage=30');
  const buf=gzipSync(JSON.stringify({issues,roster,...meta}));
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Content-Encoding','gzip');
  if(data.done===data.total)res.setHeader('Vercel-CDN-Cache-Control','public,s-maxage=20');
  return res.status(200).end(buf);
}
module.exports={live,sync,serve,run,signature,fingerprint,needsWrite};