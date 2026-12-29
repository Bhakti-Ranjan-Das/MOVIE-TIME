import site from "./site.html?raw";
export const dynamic="force-dynamic";
export function GET(){return new Response(site,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}})}
