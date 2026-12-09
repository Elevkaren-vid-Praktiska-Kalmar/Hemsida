'use strict';
const crypto=require('node:crypto');
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes){let bits=0,v=0,out='';for(const b of bytes){v=(v<<8)|b;bits+=8;while(bits>=5){out+=ALPHABET[(v>>>(bits-5))&31];bits-=5;}}if(bits)out+=ALPHABET[(v<<(5-bits))&31];return out;}
function decode32(s){let bits=0,v=0,out=[];for(const c of s){const n=ALPHABET.indexOf(c);if(n<0)throw Error('Invalid TOTP secret');v=(v<<5)|n;bits+=5;if(bits>=8){out.push((v>>>(bits-8))&255);bits-=8;}}return Buffer.from(out);}
function secret(){return base32(crypto.randomBytes(20));}
function codeAt(s,step){const n=Buffer.alloc(8);n.writeBigUInt64BE(BigInt(step));const hash=crypto.createHmac('sha1',decode32(s)).update(n).digest(),offset=hash[hash.length-1]&15;return String((hash.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}
function verify(s,code,now=Date.now()){if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;const t=Math.floor(now/30000);for(const step of [t,t-1,t+1])if(step>=0&&crypto.timingSafeEqual(Buffer.from(codeAt(s,step)),Buffer.from(code)))return step;return null;}
function key(){if(!process.env.JWT_SECRET)throw Error('Missing encryption configuration');return crypto.createHmac('sha256',process.env.JWT_SECRET).update('praktiskaelevkaren/totp-encryption/v1').digest();}
function seal(s,id){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(String(id)));const data=Buffer.concat([cipher.update(s,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64url')).join('.');}
function unseal(s,id){const [iv,tag,data]=s.split('.').map(x=>Buffer.from(x,'base64url'));const decipher=crypto.createDecipheriv('aes-256-gcm',key(),iv);decipher.setAAD(Buffer.from(String(id)));decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');}
function recoveryCodes(){return Array.from({length:8},()=>crypto.randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g).join('-'));}
function recoveryDigest(s){if(typeof s!=='string')return null;const v=s.trim().toUpperCase().replace(/[-\s]/g,'');return /^[0-9A-F]{20}$/.test(v)?crypto.createHash('sha256').update('totp-recovery-v1:'+v).digest('hex'):null;}
function uri(s,email){const issuer='praktiskaelevkaren.se';return 'otpauth://totp/'+encodeURIComponent(issuer)+':'+encodeURIComponent(email)+'?secret='+s+'&issuer='+encodeURIComponent(issuer)+'&algorithm=SHA1&digits=6&period=30';}
module.exports={base32,decode32,secret,codeAt,verify,seal,unseal,recoveryCodes,recoveryDigest,uri};
