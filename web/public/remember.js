'use strict';
const rememberedPlane=(()=>{
  async function access(action,value,id="mtg"){
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('plane-hub-public-cache',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('credentials');
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('credentials',action==='get'?'readonly':'readwrite');
        const table=tx.objectStore('credentials');
        if(id==='mtg'&&action!=='get')table.clear();
        const request=action==='put'?table.put(value,id):table[action](id);
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=()=>reject(tx.error);
      });
    }finally{db.close()}
  }
  async function save(token){
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token));
    await access('put',{key,iv,ciphertext});
  }
  async function load(){
    const record=await access('get');
    if(!record)return '';
    const {iv,key,ciphertext}=record;
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext));
  }
  async function cache(token){
    const record=await access('get');
    if(!record)return;
    const decrypt=async data=>new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.iv},record.key,data.ciphertext));
    if(await decrypt(record)!==token)return;
    const id='tasks-'+Array.from(record.iv).join('.');
    return {
      async read(){
        const data=await access('get',null,id);
        if(!data)return;
        const saved=JSON.parse(await decrypt(data));
        if(saved.at>Date.now()-86400000)return saved;
      },
      async write(data){
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},record.key,new TextEncoder().encode(JSON.stringify(data)));
        const current=await access('get');
        if(current&&String(current.iv)===String(record.iv))await access('put',{iv,ciphertext},id);
      },
      clear:()=>access('delete',null,id)
    };
  }
  async function prepare(){
    if(await load()!=='dashboard-view')await save('dashboard-view');
  }
  return {prepare,cache};
})();