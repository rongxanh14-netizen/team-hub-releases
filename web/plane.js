'use strict';
const uuid = /^[a-f0-9-]{36}$/i;
const fields = 'id,name,state,assignees,labels,created_by,target_date,sequence_id,priority,start_date,updated_at,created_at,archived_at,is_draft';
function picture(value){
  if(!value)return;
  try{
    const u=new URL(value,'https://pm.growx.vn');
    if(u.origin==='https://pm.growx.vn'&&!u.username&&!u.password&&u.pathname.startsWith('/api/assets/'))return u.href;
  }catch{}
}
const person = u => u?.id ? {id:u.id, picture:picture(u.avatar_url), name:u.display_name || [u.first_name,u.last_name].filter(Boolean).join(' ') || 'Thành viên Plane'} : null;
function taskUrl(code){
  return 'https://pm.growx.vn/mtg/browse/'+encodeURIComponent(code)+'/';
}
function normalize(row, project) {
  if (!uuid.test(row.id) || row.is_draft || row.archived_at || row.deleted_at) return null;
  const group = row.state?.group;
  if (group==='cancelled' || group==='canceled') return null;
  const raw = row.state?.name || '';
  const name = /^(qc|ready|pending|cancel\/delete)$/i.test(raw) ? raw :
    ({completed:'Done', started:'In Progress', unstarted:'To Do', backlog:'To Do'})[group] || raw || 'Khác';
  const key = group==='completed'?'done':group==='started'?'indeterminate':'new';
  return {
    source:'plane', planeProject:project.id, id:row.id, key:'Plane · '+project.identifier+'-'+row.sequence_id,
    url:taskUrl(project.identifier+'-'+row.sequence_id),
    summary:row.name, project:{key:'MTG',name:project.name}, duedate:row.target_date || null,
    startDate:row.start_date, created:row.created_at, updated:row.updated_at,
    status:{name,original:raw,statusCategory:{key,colorName:key==='done'?'green':key==='new'?'blue-gray':'yellow'}},
    priority:{name:row.priority || 'none'}, labels:(row.labels||[]).map(l=>l.name).filter(Boolean),
    owners:(row.assignees||[]).map(person).filter(Boolean), creator:person(row.created_by)
  };
}
module.exports={normalize,fields,uuid,picture};
