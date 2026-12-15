const test=require('node:test'),assert=require('node:assert/strict'),api=require('./api');
const token='plane_api_'+'x'.repeat(32),id='12345678-1234-1234-1234-123456789012';
process.env.PLANE_VIEW_MODE='public';process.env.PLANE_VIEW_KEY=token;
async function call(body,auth=token,method='POST',handler=api){
 const result={setHeader(k,v){this[k]=v},status(code){this.code=code;return this},json(data){this.data=data}};
 await handler({method,headers:{authorization:'Bearer '+auth},body},result);
 assert.match(result['Cache-Control'],/no-store/);
 return result;
}
async function worker(t){
 let handle;
 t.mock.method(require('./sync'),'run',async(req,res,handler)=>{handle=handler});
 await call({action:'sync'});
 return (body,auth)=>call(body,auth,'POST',handle);
}
test('public clients cannot fan out to Plane',async t=>{
 const upstream=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request')});
 for(const action of ['projects','members','tasks','stamps'])assert.equal((await call({action})).code,400);
 assert.equal(upstream.mock.callCount(),0);
});
test('only read operations',async()=>{
 assert.equal((await call({},token,'PATCH')).code,405);
 assert.equal((await call({},'')).code,400);
 assert.equal((await call({action:'save'})).code,400);
 assert.equal((await call({action:'tasks',project:{id:'../'}})).code,400);
});
test('only use configured key and limit returned fields',async t=>{
 const call=await worker(t);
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
 const call=await worker(t);
 t.mock.method(global,'fetch',async()=>{throw Error(token)});
 const r=await call({action:'projects'});assert.equal(r.code,502);assert.deepEqual(r.data,{});
});
test('web cannot mutate Plane even if a key is supplied',async t=>{
 const upstream=t.mock.method(global,'fetch',async()=>{throw Error('unexpected request')});
 for(const method of ['PATCH','DELETE','PUT'])assert.equal((await call({action:'tasks'},token,method)).code,405);
 for(const action of ['edit','save','create','delete','update'])assert.equal((await call({action})).code,400);
 assert.equal(upstream.mock.callCount(),0);
});

test('preview loads fewer recent tasks and preserves the normal history size',async t=>{
 const call=await worker(t);
 const calls=[];
 t.mock.method(global,'fetch',async url=>{calls.push(url);return Response.json({results:[]})});
 for(const preview of [true,false])await call({action:'tasks',project:{id,name:'Test',identifier:'DEMO'},compact:true,preview});
 assert.equal(calls[0].searchParams.get('order_by'),'-updated_at');
 assert.deepEqual(calls.map(u=>u.searchParams.get('per_page')),['32','100']);
});

test('server grants no reads without an explicit audience and never returns its key',async t=>{
 const call=await worker(t);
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

test('first web view reads a single snapshot and does not query projects',async()=>{
 const window={},calls=[];
 const fetch=async url=>{
   calls.push(url);
   return Response.json({roster:{Design:['Demo']},issues:[{id:'item'}],done:30,total:30,at:Date.now()});
 };
 require('node:vm').runInNewContext(require('node:fs').readFileSync('public/web.js','utf8'),{window,fetch,AbortSignal,setTimeout,clearTimeout});
 const c=window.planeDesktop;
 await c.connect();
 assert.equal((await c.profile()).roster.Design[0],'Demo');
 assert.equal((await c.plane()).issues.length,1);
 assert.deepEqual(calls,['/api/snapshot']);
 await c.plane();
 assert.deepEqual(calls,['/api/snapshot','/api/snapshot']);
});

test('live tabs read only metadata until a revision changes',async()=>{
 const window={},calls=[];let revision=1;
 const fetch=async url=>{
   calls.push(url);
   const meta={at:Date.now(),revision,done:30,total:30};
   return Response.json(url.endsWith('live=1')?meta:{...meta,roster:{},issues:[{id:revision}]});
 };
 require('node:vm').runInNewContext(require('node:fs').readFileSync('public/web.js','utf8'),{window,fetch,AbortSignal});
 const c=window.planeDesktop;
 await c.connect();assert.equal((await c.plane()).issues[0].id,1);
 assert.equal((await c.plane()).unchanged,true);
 revision++;
 assert.equal((await c.plane()).issues[0].id,2);
 assert.deepEqual(calls,['/api/snapshot','/api/snapshot?live=1','/api/snapshot?live=1','/api/snapshot?v=2']);
});
