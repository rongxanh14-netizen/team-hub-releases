'use strict';
const rememberedPlane=(()=>{
  async function access(action,value){
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('plane-hub-personal',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('credentials');
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('credentials',action==='get'?'readonly':'readwrite');
        const table=tx.objectStore('credentials');
        const request=action==='put'?table.put(value,'mtg'):table[action]('mtg');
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
  return {save,load,clear:()=>access('delete')};
})();