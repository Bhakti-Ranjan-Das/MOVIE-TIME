import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { createLocalServer } from '../local/server.mjs';

test('standalone server serves latest source and persists reviews after restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'movie-time-local-'));
 const dbPath=join(dir,'library.sqlite');
 let server;
 const oldDb=new DatabaseSync(dbPath);oldDb.exec(readFileSync('drizzle/0000_short_stephen_strange.sql','utf8'));
 oldDb.prepare('INSERT INTO movie_library(user_id,state_json,revision,recent_batches,updated_at) VALUES(?,?,?,?,?)').run('movie-time-local-owner',JSON.stringify({watched:['rrr'],watchlist:[],reviews:{},collections:[],profile:'Bhakti',extraCatalog:[]}),1,'[]',Date.now());oldDb.close();
 async function boot(){
  server=createLocalServer({dbPath});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  return 'http://127.0.0.1:'+server.address().port;
 }
 async function stop(){await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));server=null;}
 try{
  let base=await boot();
  const home=await fetch(base);assert.equal(home.status,200);assert.match(await home.text(),/poster-seeds\.js/);
  const seed=await fetch(base+'/poster-seeds.js');assert.equal(seed.status,200);assert.match(await seed.text(),/Avengers_Doomsday_poster/);
  const initial=await (await fetch(base+'/api/library')).json();assert.ok(initial.state.watched.includes('rrr'));
  const health=await (await fetch(base+'/api/health')).json();assert.equal(health.storage,'SQLite');
  const post=await fetch(base+'/api/library',{method:'POST',headers:{'Content-Type':'application/json','Origin':base},body:JSON.stringify({batchId:'localtest_001',operations:[{type:'review.set',id:'dune',value:{verdict:'love',text:'Persistence test',rating:9,date:'2026-12-29T00:00:00Z'}},{type:'membership',list:'watchlist',id:'dune',value:true}]})});
  assert.equal(post.status,200);assert.equal((await post.json()).state.reviews.dune.rating,9);
  const bad=await fetch(base+'/api/library',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://evil.test'},body:'{}'});assert.equal(bad.status,403);
  const hidden=await fetch(base+'/data/library.sqlite');assert.equal(hidden.status,404);
  const fake=await fetch(base+'/api/posters',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[]})});assert.equal(fake.status,200);
  await stop();base=await boot();
  const restored=await (await fetch(base+'/api/library')).json();assert.equal(restored.state.reviews.dune.text,'Persistence test');assert.ok(restored.state.watchlist.includes('dune'));assert.ok(restored.state.watched.includes('rrr'));
 }finally{if(server)await stop();rmSync(dir,{recursive:true,force:true})}
});
