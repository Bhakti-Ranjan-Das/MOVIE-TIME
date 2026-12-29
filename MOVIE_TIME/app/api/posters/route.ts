import {env} from "cloudflare:workers";
import {handlePosters} from "../../../lib/movie-posters.mjs";
export const dynamic="force-dynamic";
export const POST=(request:Request)=>handlePosters(request,env.DB);
