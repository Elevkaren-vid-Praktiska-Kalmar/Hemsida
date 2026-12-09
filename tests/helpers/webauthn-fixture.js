// Minimal software authenticator used only to exercise genuine ES256 verification.
const crypto=require('node:crypto');
const b64=b=>Buffer.from(b).toString('base64url');
function head(major,n){if(n<24)return Buffer.from([(major<<5)|n]);if(n<256)return Buffer.from([(major<<5)|24,n]);return Buffer.from([(major<<5)|25,n>>8,n&255]);}
function cbor(v){if(Buffer.isBuffer(v))return Buffer.concat([head(2,v.length),v]);if(typeof v==='number')return v>=0?head(0,v):head(1,-1-v);if(typeof v==='string'){const b=Buffer.from(v);return Buffer.concat([head(3,b.length),b]);}if(v instanceof Map)return Buffer.concat([head(5,v.size),...Array.from(v,([k,x])=>Buffer.concat([cbor(k),cbor(x)]))]);throw Error('Unsupported test CBOR');}
function createAuthenticator(origin='https://praktiskaelevkaren.se',rpID='praktiskaelevkaren.se'){
 const pair=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=pair.publicKey.export({format:'jwk'}),id=crypto.randomBytes(32);
 const rp=crypto.createHash('sha256').update(rpID).digest();
 function client(type,challenge,override){return Buffer.from(JSON.stringify({type,challenge,origin:override||origin,crossOrigin:false}));}
 function data(flags,counter){const n=Buffer.alloc(4);n.writeUInt32BE(counter);return Buffer.concat([rp,Buffer.from([flags]),n]);}
 function register(options){const len=Buffer.alloc(2);len.writeUInt16BE(id.length);const cose=cbor(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));const auth=Buffer.concat([data(0x45,0),Buffer.alloc(16),len,id,cose]);return {id:b64(id),rawId:b64(id),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(client('webauthn.create',options.challenge)),attestationObject:b64(cbor(new Map([['fmt','none'],['attStmt',new Map()],['authData',auth]]))),transports:['usb']}};}
 function assertion(options,counter,{wrongOrigin,uv=true}={}){const cd=client('webauthn.get',options.challenge,wrongOrigin),ad=data(uv?5:1,counter),signature=crypto.sign('sha256',Buffer.concat([ad,crypto.createHash('sha256').update(cd).digest()]),pair.privateKey);return {id:b64(id),rawId:b64(id),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:b64(cd),authenticatorData:b64(ad),signature:b64(signature),userHandle:null}};}
 return {id:b64(id),register,assertion};
}
module.exports={createAuthenticator};
