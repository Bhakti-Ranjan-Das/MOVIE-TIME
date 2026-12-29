import {env} from "cloudflare:workers";
import {handleLibrary} from "../../../lib/movie-library.mjs";
export const dynamic="force-dynamic";
export const GET=(request:Request)=>handleLibrary(request,env.DB);
export const POST=(request:Request)=>handleLibrary(request,env.DB);
