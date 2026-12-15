const test=require('node:test'),assert=require('node:assert/strict');
const {sync,signature}=require('./sync');
const ok=(results,stamps=[],cursor=null)=>({status:200,body:{results,stamps,cursor}});
const project={id:'p',name:'Test'};
function fixture(load){
  return body=>body.action==='projects'?ok([project]):body.action==='members'?ok([{id:'u',name:'Demo'}]):load(body);
}
const task=id=>({id,owners:[{id:'u'}]});
test('resume interrupted pages and refresh only changed projects',async()=>{
  const data={projects:{}};
  const source=fixture(({cursor})=>cursor?ok([task('b')],['b:1']):ok([task('a')],['a:1'],'page2'));
  assert.equal((await sync(data,source,{maxReads:3})).done,0);
  assert.equal(data.projects.p.pending.cursor,'page2');
  assert.equal((await sync(data,source)).tasks,2);
  assert.equal(data.projects.p.tasks[0].owners[0].name,'Demo');
  data.projects.p.checked=1;
  let full=0;
  await sync(data,fixture(({action})=>{if(action!=='stamps')full++;return ok([],['b:1','a:1'])}));
  assert.equal(full,0);
  assert.equal(data.projects.p.tasks.length,2);
  data.projects.p.checked=1;
  await sync(data,fixture(({action})=>action==='stamps'?ok([],['b:2']):ok([task('b')],['b:2'])));
  assert.deepEqual(data.projects.p.tasks.map(t=>t.id),['b']);
});
test('failed partial refresh retains the old complete project and denied data is removed',async()=>{
  const data={projects:{p:{tasks:[task('old')]},denied:{tasks:[task('private')]}}};
  await sync(data,fixture(()=>ok([task('new')],['new:1'],'more')),{maxReads:3});
  assert.equal(data.projects.p.tasks[0].id,'old');
  assert.equal(data.projects.denied,undefined);
  await sync(data,fixture(()=>({status:403})));
  assert.equal(data.projects.p.tasks.length,0);
  await sync(data,()=>({status:401}));
  assert.ok(data.blocked);
  assert.deepEqual(data.projects,{});
});
test('unsigned requests cannot run sync',async()=>{
  const api=require('./api');
  process.env.PLANE_VIEW_MODE='public';process.env.PLANE_VIEW_KEY='plane_api_'+'a'.repeat(32);
  let status;
  await api({headers:{},method:'POST',body:{action:'sync'}},{setHeader(){},status(s){status=s;return this},json(){}});
  assert.equal(status,403);
});