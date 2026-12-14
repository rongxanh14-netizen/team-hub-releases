'use strict';
const {fields,normalize,uuid}=require('../plane');
const root='https://pm.growx.vn/api/v1/workspaces/mtg/projects/';
function roster(){
  try{
    const {teams}=JSON.parse(process.env.TEAM_HUB_CONFIG);
    return Object.fromEntries(['Design','Video','Planner'].map(k=>[k,(teams[k]||[]).map(pair=>pair[1]).filter(n=>typeof n==='string')]));
  }catch{return {}}
}
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const reply=(code,data={})=>res.status(code).json(data);
  if(req.method!=='POST'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return reply(405);
  const key=/^Bearer (plane_api_[a-zA-Z0-9_-]{16,256})$/.exec(req.headers.authorization||'')?.[1];
  if(!key)return reply(401);
  try{
    const {action,project,cursor}=req.body||{};
    const tasks=action==='tasks';
    if(!tasks&&action!=='projects')return reply(400);
    if(tasks&&(!project||typeof project.id!=='string'||!uuid.test(project.id)||typeof project.name!=='string'||typeof project.identifier!=='string'))return reply(400);
    if(cursor!=null&&(typeof cursor!=='string'||cursor.length>512))return reply(400);
    const url=new URL(tasks?root+project.id+'/work-items/':root);
    if(tasks){
      url.searchParams.set('fields',fields);
      url.searchParams.set('expand','state,assignees,labels,created_by');
      url.searchParams.set('per_page','150');
    }
    if(cursor)url.searchParams.set('cursor',cursor);
    const response=await fetch(url,{method:'GET',headers:{'X-API-Key':key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
    if(!response.ok)return reply([401,403,429].includes(response.status)?response.status:502);
    const data=await response.json();
    const rows=Array.isArray(data)?data:data.results;
    if(!Array.isArray(rows)||data.next_page_results&&!data.next_cursor)return reply(502);
    const results=tasks?rows.map(row=>normalize(row,{id:project.id,name:project.name,identifier:project.identifier})).filter(Boolean):
      rows.filter(row=>uuid.test(row.id)).map(({id,name,identifier})=>({id,name,identifier}));
    return reply(200,{results,cursor:data.next_page_results?data.next_cursor:null,roster:!tasks&&!cursor&&rows.length?roster():undefined});
  }catch{return reply(502)}
};