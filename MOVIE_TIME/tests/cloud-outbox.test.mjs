import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const js=readFileSync('public/cloud-library.js','utf8');
test('unsent operations survive reload, another tab, and account change without crossing accounts',()=>{
 const data=new Map();const storage={get length(){return data.size},key(i){return [...data.keys()][i]??null},getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const context=()=>{const c=vm.createContext({localStorage:storage,crypto:globalThis.crypto,Date,Map,Set,JSON});vm.runInContext(js,c);return c};
 let a=context();vm.runInContext("cloudMeta.account='alice';enqueueCloud([{type:'membership',list:'watched',id:'dune',value:true}])",a);
 // Another tab writes its own operation before either is synced.
 let b=context();vm.runInContext("cloudMeta.account='alice';enqueueCloud([{type:'membership',list:'watchlist',id:'rrr',value:true}])",b);
 const c=context();vm.runInContext("cloudMeta.account='alice';restoreOutbox('alice')",c);
 assert.equal(vm.runInContext('cloudMeta.pending.length',c),2);
 const bob=context();vm.runInContext("cloudMeta.account='bob';restoreOutbox('bob')",bob);assert.equal(vm.runInContext('cloudMeta.pending.length',bob),0);
 vm.runInContext('ackOutbox(cloudMeta.pending[0]);cloudMeta.pending=[];restoreOutbox("alice")',c);
 assert.equal(vm.runInContext('cloudMeta.pending.length',c),1);
});
