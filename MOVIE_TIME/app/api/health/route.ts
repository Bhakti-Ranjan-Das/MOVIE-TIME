import {env} from "cloudflare:workers";
export const dynamic="force-dynamic";
export async function GET(){
 const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
 try{if(!env.DB)throw Error("DB not bound");await env.DB.prepare("SELECT 1 FROM movie_library LIMIT 1").first();return new Response(JSON.stringify({ok:true,storage:"D1",schema:"movie_library"}),{headers})}catch{return new Response(JSON.stringify({ok:false,storage:"unavailable"}),{status:503,headers})}
}
