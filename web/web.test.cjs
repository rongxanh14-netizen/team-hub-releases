const test=require('node:test'),assert=require('node:assert/strict'),api=require('./api');
const token='plane_api_'+'x'.repeat(32),id='12345678-1234-1234-1234-123456789012';
process.env.PLANE_VIEW_MODE='public';process.env.PLANE_VIEW_KEY=token;
async function call(body,auth=token,method='POST'){
 const result={setHeader(k,v){this[k]=v},status(code){this.code=code;return this},json(data){this.data=data}};
 await api({method,headers:{authorization:'Bearer '+auth},body},result);
 assert.match(result['Cache-Control'],/no-store/);
 return result;
}
test('only read operations',async()=>{
 assert.equal((await call({},token,'PATCH')).code,405);
 assert.equal((await call({},'')).code,400);
 assert.equal((await call({action:'save'})).code,400);
 assert.equal((await call({action:'tasks',project:{id:'../'}})).code,400);
});
test('only use configured key and limit returned fields',async t=>{
 const seen=[];
 t.mock.method(global,'fetch',async (url,opts)=>{
  assert.equal(url.origin,'https://pm.growx.vn');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  seen.push(opts.headers['X-API-Key']);
  return Response.json({results:[{id,name:'Demo',identifier:'MTG',sequence_id:1,secret:token}]});
 });
 const project={id,name:'Demo',identifier:'MTG'};
 const a=await call({action:'projects'}),b=await call({action:'tasks',project},token+'b');
 assert.deepEqual(seen,[token,token]);assert.deepEqual(a.data.results,[project]);
 assert.equal(b.data.results[0].summary,'Demo');assert.ok(!JSON.stringify([a,b]).includes(token));
});
test('suppress upstream errors',async t=>{
 t.mock.method(global,'fetch',async()=>{throw Error(token)});
 const r=await call({action:'projects'});assert.equal(r.code,502);assert.deepEqual(r.data,{});
});
test('show other teams before a large project finishes and keep all pages',async()=>{
 const calls=[],updates=[],window={};
 let resolve;
 const gate=new Promise(r=>resolve=r);
 const fetch=async(_,o)=>{
   const {project,cursor,preview}=JSON.parse(o.body);
   if(!project)return Response.json({results:Array.from({length:30},(_,i)=>({id:String(i)}))});
   calls.push(project.id);
   if(project.id==='0'&&!preview)await gate;
   return Response.json({results:[{id:project.id+(cursor||'')}],cursor:project.id==='0'&&!cursor?'more':null});
 };
 require('node:vm').runInNewContext(require('node:fs').readFileSync('public/web.js','utf8'),{window,location:{hash:""},fetch,AbortSignal,setTimeout,clearTimeout});
 const client=window.planeDesktop;
 await client.connect(token);
 client.onPlaneProgress(u=>updates.push(u));
 const result=client.plane();
 await new Promise(r=>setImmediate(r));
 assert.equal(new Set(calls.slice(0,30)).size,30);
 assert.equal(calls[30],'0');
 assert.ok(updates.some(u=>u.issues[0].id==='29'));
 resolve();
 assert.equal((await result).issues.length,31);
});

test('web cannot mutate Plane even if a key is supplied',async t=>{
 const upstream=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request')});
 for(const method of ['PATCH','DELETE','PUT'])assert.equal((await call({action:'tasks'},token,method)).code,405);
 for(const action of ['edit','save','create','delete','update'])assert.equal((await call({action})).code,400);
 assert.equal(upstream.mock.callCount(),0);
});

test('cached tasks render before remote checks, skip unchanged tasks, remove revoked and deleted items',async()=>{
 let pages=0,checks=0;
 const window={},events=[];
 const fetch=async(_,options)=>{
   const {action}=JSON.parse(options.body);
   if(action==='projects')return Response.json({results:[{id:'p',identifier:'MTG',name:'Demo'}]});
   if(action==='members')return Response.json({results:[{id:'m',name:'Demo'}]});
   if(action==='stamps')return Response.json({results:[],stamps:++checks===1?['t:1']:[]});
   pages++;return Response.json({results:[],stamps:[]});
 };
 const saved={issues:[{id:'t',planeProject:'p'},{id:'hidden',planeProject:'not-allowed'}],updated:{p:Date.now()},stamps:{p:'t:1'}};
 const rememberedPlane={cache:async()=>({read:async()=>saved,write:async()=>{}})};
 require('node:vm').runInNewContext(require('node:fs').readFileSync('public/web.js','utf8'),{window,location:{hash:""},fetch,AbortSignal,setTimeout,clearTimeout,rememberedPlane});
 const c=window.planeDesktop;
 await c.connect(token);c.onPlaneProgress(e=>events.push(e));
 assert.equal((await c.plane()).issues.length,1);
 assert.equal(events[0].snapshot,true);assert.equal(events[0].issues.length,1);assert.equal(pages,0);
 assert.equal((await c.plane()).issues.length,0);assert.equal(pages,1);
});

test('preview loads fewer recent tasks and preserves the normal history size',async t=>{
 const calls=[];
 t.mock.method(global,'fetch',async url=>{calls.push(url);return Response.json({results:[]})});
 for(const preview of [true,false])await call({action:'tasks',project:{id,name:'Test',identifier:'DEMO'},compact:true,preview});
 assert.equal(calls[0].searchParams.get('order_by'),'-updated_at');
 assert.deepEqual(calls.map(u=>u.searchParams.get('per_page')),['32','100']);
});

test('server grants no reads without an explicit audience and never returns its key',async t=>{
 const get=t.mock.method(global,'fetch',async()=>Response.json({results:[]}));
 try{
  delete process.env.PLANE_VIEW_MODE;
  assert.equal((await call({action:'projects'})).code,503);
  process.env.PLANE_VIEW_MODE='link';
  assert.equal((await call({action:'projects'})).code,503);
  assert.equal(get.mock.callCount(),0);
  process.env.PLANE_VIEW_MODE='public';
  const res=await call({action:'projects'},'');
  assert.equal(res.code,200);
  assert.equal(get.mock.calls[0].arguments[1].headers['X-API-Key'],token);
  assert.ok(!JSON.stringify(res.data).includes(token));
 }finally{process.env.PLANE_VIEW_MODE='public'}
});
