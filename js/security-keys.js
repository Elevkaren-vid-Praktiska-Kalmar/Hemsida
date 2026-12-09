(()=>{'use strict';
 const supported=()=>!!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials?.create&&navigator.credentials?.get);
 const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
 const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 function creation(o){return {...o,challenge:decode(o.challenge),user:{...o.user,id:decode(o.user.id)},excludeCredentials:(o.excludeCredentials||[]).map(k=>({...k,id:decode(k.id)}))};}
 function request(o){return {...o,challenge:decode(o.challenge),allowCredentials:(o.allowCredentials||[]).map(k=>({...k,id:decode(k.id)}))};}
 function json(c,registration){const r=c.response;return {id:c.id,rawId:encode(c.rawId),type:c.type,authenticatorAttachment:c.authenticatorAttachment||undefined,clientExtensionResults:c.getClientExtensionResults(),response:registration?{clientDataJSON:encode(r.clientDataJSON),attestationObject:encode(r.attestationObject),transports:r.getTransports?.()||[]}:{clientDataJSON:encode(r.clientDataJSON),authenticatorData:encode(r.authenticatorData),signature:encode(r.signature),userHandle:r.userHandle?encode(r.userHandle):null}};}
 async function ceremony(options,register){if(!supported())throw Error('Webbläsaren stöder inte säkerhetsnycklar. Använd en annan webbläsare eller en reservkod.');try{const c=register?await navigator.credentials.create({publicKey:creation(options)}):await navigator.credentials.get({publicKey:request(options)});if(!c)throw Error('Avbruten');return json(c,register);}catch(e){if(e.name==='NotAllowedError'||e.name==='AbortError')throw Error('Verifieringen avbröts eller tog för lång tid. Försök igen.');if(e.name==='InvalidStateError')throw Error('Säkerhetsnyckeln är redan registrerad.');throw e;}}
 window.securityKeys={supported,create:o=>ceremony(o,true),get:o=>ceremony(o,false)};
})();
