// One Cloudflare Worker serves the static website and its API.
// Static files are handled by Workers Static Assets. /api is forwarded to
// one Durable Object, which owns the Mongoose connection to MongoDB Atlas.
import { createServer } from "node:http";
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";
import createApp from "./app.js";
import isApiRequest from "./utils/is-api-request.js";
import siteAssetPath from "./utils/site-asset-path.js";

const API_PORT = 8787;

export class MongoDBConnection extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.reactionContext=ctx;

    const app = createApp({ withSite: false, compress: false, env });
    const server = createServer(app);

    // This is an internal Workers routing port, not a public network port.
    server.listen(API_PORT);
  }

  async fetch(request) {
    const url=new URL(request.url);
    if(url.pathname==='/api/reactions/live'){
      // An anonymous read-only invalidation channel. Never inspect the cookie
      // or attach an account, voter token, IP address or message content.
      if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
      if(request.headers.get('Origin')!==url.origin)return new Response('Forbidden',{status:403});
      if(this.reactionContext.getWebSockets('reactions').length>=200)return new Response('Busy',{status:503});
      const [client,server]=Object.values(new WebSocketPair());
      this.reactionContext.acceptWebSocket(server,['reactions']);
      return new Response(null,{status:101,webSocket:client});
    }
    const response=await handleAsNodeRequest(API_PORT, request);
    const vote=/^\/api\/reactions\/vote\/(post|comment|confession|confession-comment)\/([a-f0-9]{24})$/.exec(url.pathname);
    if(request.method==='PUT'&&vote&&response.ok){
      const event=JSON.stringify({key:vote[1]+':'+vote[2]});
      for(const ws of this.reactionContext.getWebSockets('reactions')){try{ws.send(event);}catch{}}
    }
    return response;
  }
  webSocketMessage(ws){ws.close(1008,'Read-only channel');}
  webSocketError(ws){try{ws.close(1011,'Connection error');}catch{}}
  webSocketClose(ws,code,reason){if(ws.readyState!==3){try{if(code>=1000&&code<5000&&![1004,1005,1006,1015].includes(code))ws.close(code,reason);else ws.close();}catch{}}}
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;

    // Keep every existing same-origin /api endpoint unchanged.
    if (isApiRequest(pathname)) {
      // This object holds a connection and transient socket state only. The
      // versioned instance replaces the old HTTP bridge; content stays in Atlas.
      try {
        const id = env.MONGODB_CONNECTION.idFromName("elevkaren-api-v8");
        const api = env.MONGODB_CONNECTION.get(id);
        return await api.fetch(request);
      } catch (error) {
        // Do not retry writes automatically; a request may already have committed.
        console.error('API bridge unavailable', error?.name || 'Error');
        return Response.json({error:'Servern är tillfälligt otillgänglig. Försök igen om en stund.'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'5'}});
      }
    }

    // Serve canonical pages from exact files, without an asset-layer redirect.
    const assetPath=siteAssetPath(pathname);
    if(assetPath!==pathname) {
      const url=new URL(request.url);url.pathname=assetPath;
      return env.ASSETS.fetch(new Request(url,request));
    }
    return env.ASSETS.fetch(request);
  },
};
