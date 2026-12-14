'use strict';
const {fields,normalize,uuid,picture:normalizeAvatar}=require('../plane');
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
    const {action,project,cursor,compact}=req.body||{};
    const light=action==='stamps',members=action==='members',tasks=action==='tasks'||light;
    if(!members&&!tasks&&action!=='projects')return reply(400);
    if(tasks&&(!project||typeof project.id!=='string'||!uuid.test(project.id)||typeof project.name!=='string'||typeof project.identifier!=='string'))return reply(400);
    if(cursor!=null&&(typeof cursor!=='string'||cursor.length>512))return reply(400);
    const url=new URL(members?'../members/':tasks?project.id+'/work-items/':'',root);
    if(members)url.searchParams.set('per_page','100');
    if(tasks){
      url.searchParams.set('fields',light?'id,updated_at':fields);
      if(!light)url.searchParams.set('order_by','-updated_at');
      if(!light)url.searchParams.set('expand',compact?'state,labels':'state,assignees,labels,created_by');
      url.searchParams.set('per_page',light?'1000':'100');
    }
    if(cursor)url.searchParams.set('cursor',cursor);
    const response=await fetch(url,{method:'GET',headers:{'X-API-Key':key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
    if(!response.ok)return reply([401,403,429].includes(response.status)?response.status:502);
    const data=await response.json();
    const rows=Array.isArray(data)?data:data.results;
    if(!Array.isArray(rows)||data.next_page_results&&!data.next_cursor)return reply(502);
    const stamps=tasks?rows.map(row=>row.id+':'+row.updated_at):undefined;
    const ref=value=>typeof value==='string'?{id:value}:value;
    const results=members?rows.filter(u=>uuid.test(u.id)).map(u=>({id:u.id,name:u.display_name||[u.first_name,u.last_name].filter(Boolean).join(' ')||'Thành viên Plane',picture:normalizeAvatar(u.avatar_url)})):
      light?[]:tasks?rows.map(row=>normalize({...row,assignees:(row.assignees||[]).map(ref),created_by:ref(row.created_by)},{id:project.id,name:project.name,identifier:project.identifier})).filter(Boolean):
      rows.filter(row=>uuid.test(row.id)).sort((a,b)=>Number(!!a.archived_at)-Number(!!b.archived_at)||(b.total_members||0)-(a.total_members||0)||String(b.updated_at||'').localeCompare(String(a.updated_at||''))).map(({id,name,identifier,updated_at})=>updated_at?{id,name,identifier,updated_at}:{id,name,identifier});
    
    return reply(200,{results,stamps,cursor:data.next_page_results?data.next_cursor:null,roster:!tasks&&!members&&!cursor&&rows.length?roster():undefined});
  }catch{return reply(502)}
};