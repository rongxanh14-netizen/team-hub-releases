'use strict';
const {fields,normalize,uuid,picture:normalizeAvatar}=require('../plane');
const root='https://pm.growx.vn/api/v1/workspaces/mtg/projects/';
function roster(){
  try{
    const {teams}=JSON.parse(process.env.TEAM_HUB_CONFIG);
    return Object.fromEntries(['Design','Video','Planner'].map(k=>[k,(teams[k]||[]).map(pair=>pair[1]).filter(n=>typeof n==='string')]));
  }catch{return {}}
}
module.exports=(req,res)=>handle(req,res,false);
async function handle(req,res,internal){
  res.setHeader('Cache-Control','private, no-store');
  const reply=(code,data={})=>res.status(code).json(data);
  if((req.method!=='POST'&&req.method!=='GET')||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return reply(405);
  const key=process.env.PLANE_VIEW_KEY?.trim();
  const mode=process.env.PLANE_VIEW_MODE;
  if(!/^plane_api_[a-zA-Z0-9_-]{16,256}$/.test(key||'')||mode!=='public')return reply(req.method==='GET'?403:503);
  try{
    if(req.method==='GET')return await require('../sync').serve(res,roster(),req,(request,response)=>handle(request,response,true));
    if(!internal){
      if(req.body?.action!=='sync')return reply(400);
      return await require('../sync').run(req,res,(request,response)=>handle(request,response,true));
    }
    const {action,project,cursor,compact,preview}=req.body||{};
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
      url.searchParams.set('per_page',light?'1000':preview===true?'32':'100');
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
      rows.filter(row=>uuid.test(row.id)).sort((a,b)=>Number(!!a.archived_at)-Number(!!b.archived_at)||(b.total_members||0)-(a.total_members||0)).map(({id,name,identifier,updated_at})=>updated_at?{id,name,identifier,updated_at}:{id,name,identifier});
    
    return reply(200,{results,stamps,cursor:data.next_page_results?data.next_cursor:null,roster:!tasks&&!members&&!cursor&&rows.length?roster():undefined});
  }catch{return reply(502)}
};