// Standalone, single-user MOVIE TIME server. Node.js 22.13+; no npm dependencies.
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { handleLibrary } from '../lib/movie-library.mjs';
import {createAuth} from './auth.mjs';
import { handlePosters } from '../lib/movie-posters.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicRoot = resolve(root, 'public');
const html = readFileSync(resolve(root,'app/site.html'));
let peopleIndex;
const migrations = readdirSync(resolve(root,'drizzle')).filter(x=>x.endsWith('.sql')).sort().map(x=>readFileSync(resolve(root,'drizzle',x),'utf8').replace(/CREATE TABLE /g,'CREATE TABLE IF NOT EXISTS ').replace(/CREATE (UNIQUE )?INDEX /g,(_,u)=>'CREATE '+(u||'')+'INDEX IF NOT EXISTS '));
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
const headers = {'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer-when-downgrade','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Cache-Control':'no-cache'};

export function createLocalServer({dbPath=resolve(root,'data/movie-time.sqlite'),authOptions}={}){
  mkdirSync(dirname(dbPath),{recursive:true});
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
  sqlite.exec('PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
  for(const migration of migrations)sqlite.exec(migration);
  const auth=createAuth(sqlite,authOptions);
  const db = {async batch(queries){sqlite.exec('BEGIN IMMEDIATE');try{const r=queries.map(q=>q.execute());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}},prepare(sql){return {bind(...args){return {
    async first(){return sqlite.prepare(sql).get(...args)},
    execute(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}},
    async run(){return this.execute()}
  }}}}};
  const server = http.createServer(async (req,res)=>{
    const json = (status,value)=>{res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
    try{
      const authority = req.headers.host || '';
      const port=server.address()?.port;
      if(!['localhost:'+port,'127.0.0.1:'+port].includes(authority))return json(403,{error:'This service is for localhost only.'});
      const url=new URL(req.url,'http://'+authority);
      if(url.host!==authority)return json(403,{error:'Invalid host.'});
      if(req.headers['sec-fetch-site']==='cross-site'&&url.pathname.startsWith('/api/'))return json(403,{error:'Cross-site requests rejected.'});
      if(url.pathname==='/api/people'&&req.method==='GET'){
        const q=String(url.searchParams.get('q')||'').normalize('NFKC').toLowerCase().trim();if(q.length<2||q.length>100)return json(400,{error:'Enter 2–100 characters.'});
        peopleIndex??=JSON.parse(readFileSync(resolve(root,'local/people-index.json'),'utf8'));
        const exact=[],starts=[],contains=[];for(const [key,name,roles,titles] of peopleIndex){const item={name,roles,titles};if(key===q)exact.push(item);else if(key.startsWith(q)&&starts.length<20)starts.push(item);else if(key.includes(q)&&contains.length<20)contains.push(item)}
        return json(200,{results:[...exact,...starts,...contains].slice(0,20)});
      }
      if(url.pathname==='/api/health')return json(200,{ok:true,storage:'SQLite',mode:'local'});
      if(url.pathname==='/api/library'||url.pathname==='/api/posters'||url.pathname.startsWith('/api/auth/')){
        if(!['GET','POST'].includes(req.method))return json(405,{error:'Method not allowed.'});
        let body;
        if(req.method==='POST'){
          const origin=req.headers.origin;
          if((url.pathname.startsWith('/api/auth/')&&origin!==url.origin)||(origin&&origin!==url.origin))return json(403,{error:'Cross-site mutations rejected.'});
          const max=url.pathname.startsWith('/api/auth/')?20000:url.pathname==='/api/posters'?16000:1000000;
          if(Number(req.headers['content-length'])>max){req.resume();return json(413,{error:'Request too large.'})}
          const chunks=[];let total=0;
          for await (const chunk of req){total+=chunk.length;if(total>max){return json(413,{error:'Request too large.'})}chunks.push(chunk)}
          body=Buffer.concat(chunks);
        }
        if(url.pathname.startsWith('/api/auth/')){
          let data={};
          if(req.method==='POST'){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(415,{error:'JSON required.'});try{data=JSON.parse(body.toString());}catch{return json(400,{error:'Invalid JSON.'})}}
          return auth.route(req,res,url.pathname,data,json);
        }
        const user=auth.who(req);
        if(url.pathname==='/api/library'&&req.method==='POST'&&req.headers['x-movie-account']&&req.headers['x-movie-account']!==auth.account(user))return json(409,{error:'Account changed. Reload before editing.'});
        const requestHeaders=new Headers();
        for(const name of ['content-type','origin','sec-fetch-site']){if(req.headers[name])requestHeaders.set(name,req.headers[name])}
        // Only server-verified session identity is used. Guest retains prior local library.
        requestHeaders.set('oai-authenticated-user-id',user.id);
        requestHeaders.set('oai-authenticated-user-full-name',encodeURIComponent(user.name));
        requestHeaders.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');
        const request=new Request(url,{method:req.method,headers:requestHeaders,body});
        const response=await (url.pathname==='/api/library'?handleLibrary(request,db):handlePosters(request,db));
        res.writeHead(response.status,{...headers,...Object.fromEntries(response.headers)});res.end(Buffer.from(await response.arrayBuffer()));return;
      }
      if(!['GET','HEAD'].includes(req.method))return json(405,{error:'Method not allowed.'});
      if(url.pathname==='/'){
        res.writeHead(200,{...headers,'Content-Type':types['.html'],'Content-Length':html.length});
        return res.end(req.method==='HEAD'?undefined:html);
      }
      const path=resolve(publicRoot,'.'+decodeURIComponent(url.pathname));
      if(!path.startsWith(publicRoot+sep)||!existsSync(path)||!statSync(path).isFile())return json(404,{error:'Not found.'});
      res.writeHead(200,{...headers,'Content-Type':types[extname(path)]||'application/octet-stream','Content-Length':statSync(path).size});
      if(req.method==='HEAD')return res.end();
      createReadStream(path).on('error',()=>res.destroy()).pipe(res);
    }catch(e){console.error('Local request failed:',e.message);if(!res.headersSent)json(500,{error:'Local server error.'});else res.end()}
  });
  server.on('close',()=>sqlite.close());
  return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const envFile=resolve(root,'.env');if(existsSync(envFile))process.loadEnvFile(envFile);
  const port=Number(process.env.PORT || 3000);
  if(!Number.isInteger(port)||port<1024||port>65535){console.error('PORT must be an integer from 1024 to 65535.');process.exit(1)}
  const server=createLocalServer();
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port '+port+' is busy. Stop the other server or use a different PORT.':e.message);process.exitCode=1});
  server.listen(port,'127.0.0.1',()=>console.log('\nMOVIE TIME is ready!\nOpen http://localhost:'+port+' in your browser.\nYour library is stored in data/movie-time.sqlite.\nPress Ctrl+C to stop.\n'));
}
