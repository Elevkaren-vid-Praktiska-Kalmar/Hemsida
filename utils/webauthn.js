'use strict';
const crypto=require('node:crypto');
const {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse}=require('@simplewebauthn/server');
const Challenge=require('../models/WebAuthnChallenge'),User=require('../models/User');
const fail=(status,message)=>Object.assign(Error(message),{status});
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const keys=u=>Array.isArray(u.securityKeys)?u.securityKeys:[];
const hasKeys=u=>Number(u.securityKeyCount)>0;
const version=u=>({_id:u._id,...((u.authVersion||0)===0?{$or:[{authVersion:0},{authVersion:{$exists:false}}]}:{authVersion:u.authVersion})});
function site(req){
 const origin=req.get('origin')||'https://praktiskaelevkaren.se';
 if(['https://praktiskaelevkaren.se','https://www.praktiskaelevkaren.se'].includes(origin))return {origin,rpID:'praktiskaelevkaren.se'};
 if(process.env.COOKIE_SECURE!=='true'&&/^http:\/\/localhost(?::\d{1,5})?$/.test(origin))return {origin,rpID:'localhost'};
 throw fail(400,'Säkerhetsnycklar kan endast användas på webbplatsens officiella HTTPS-adress.');
}
async function remember(u,binding,purpose,extra={}){
 const token=crypto.randomBytes(32).toString('hex');
 await Challenge.create({token,userId:u._id,version:u.authVersion||0,binding,purpose,...extra,expiresAt:new Date(Date.now()+5*60000)});
 return token;
}
async function take(u,binding,purpose,token){
 if(!validToken(token))throw fail(400,'Verifieringen saknas. Börja om.');
 const c=await Challenge.findOneAndDelete({token,userId:u._id,version:u.authVersion||0,binding,purpose,expiresAt:{$gt:new Date()}}).lean();
 if(!c)throw fail(400,'Verifieringen har gått ut eller redan använts. Börja om.');
 return c;
}
async function registration(req,u,binding,name,external){
 if(keys(u).length>=10)throw fail(400,'Du kan ha högst tio säkerhetsnycklar.');
 const {origin,rpID}=site(req);
 const options=await generateRegistrationOptions({rpName:'Elevkåren vid Praktiska Kalmar',rpID,userID:new Uint8Array(Buffer.from(String(u._id),'hex')),userName:u.email,userDisplayName:u.name||u.email,attestationType:'none',timeout:120000,excludeCredentials:keys(u).map(k=>({id:k.id,transports:k.transports})),authenticatorSelection:{residentKey:'preferred',userVerification:'required',...(external?{authenticatorAttachment:'cross-platform'}:{})},supportedAlgorithmIDs:[-7,-257]});
 const token=await remember(u,binding,'register',{challenge:options.challenge,origin,rpID,name});
 return {options,token};
}
async function register(req,u,binding,token,response){
 const c=await take(u,binding,'register',token);const current=site(req);
 if(c.origin!==current.origin||c.rpID!==current.rpID)throw fail(400,'Webbplatsens adress ändrades.');
 let result;try{result=await verifyRegistrationResponse({response,expectedChallenge:c.challenge,expectedOrigin:c.origin,expectedRPID:c.rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});}catch{throw fail(400,'Säkerhetsnyckeln kunde inte verifieras. Försök igen.');}
 if(!result.verified||!result.registrationInfo)throw fail(400,'Säkerhetsnyckeln kunde inte verifieras.');
 const info=result.registrationInfo,k=info.credential;
 if(keys(u).some(x=>x.id===k.id))throw fail(409,'Nyckeln är redan registrerad.');
 return {id:k.id,publicKey:Buffer.from(k.publicKey).toString('base64url'),counter:k.counter,name:c.name,createdAt:new Date(),transports:(k.transports||[]).filter(t=>['usb','nfc','ble','internal','hybrid','smart-card','cable'].includes(t)),backedUp:info.credentialBackedUp===true};
}
async function authentication(req,u,binding,purpose){
 if(!keys(u).length)throw fail(400,'Det finns ingen registrerad säkerhetsnyckel.');
 const {origin,rpID}=site(req);
 const options=await generateAuthenticationOptions({rpID,timeout:120000,userVerification:'required',allowCredentials:keys(u).map(k=>({id:k.id,transports:k.transports}))});
 const token=await remember(u,binding,purpose,{challenge:options.challenge,origin,rpID});
 return {options,token};
}
async function authenticate(req,u,binding,purpose,token,response){
 const c=await take(u,binding,purpose,token),current=site(req);
 if(c.origin!==current.origin||c.rpID!==current.rpID)throw fail(400,'Webbplatsens adress ändrades.');
 const k=keys(u).find(k=>k.id===response?.id);
 if(!k)throw fail(400,'Säkerhetsnyckeln tillhör inte kontot.');
 if(response?.response?.userHandle!=null&&response.response.userHandle!==Buffer.from(String(u._id),'hex').toString('base64url'))throw fail(400,'Säkerhetsnyckeln tillhör inte kontot.');
 let result;try{result=await verifyAuthenticationResponse({response,expectedChallenge:c.challenge,expectedOrigin:c.origin,expectedRPID:c.rpID,credential:{id:k.id,publicKey:new Uint8Array(Buffer.from(k.publicKey,'base64url')),counter:k.counter,transports:k.transports},requireUserVerification:true});}catch{throw fail(400,'Verifieringen misslyckades. Använd en registrerad nyckel och försök igen.');}
 if(!result.verified)throw fail(400,'Verifieringen misslyckades.');
 const write=await User.updateOne({...version(u),securityKeys:{$elemMatch:{id:k.id,counter:k.counter}}},{$set:{'securityKeys.$.counter':result.authenticationInfo.newCounter,'securityKeys.$.lastUsedAt':new Date()}});
 if(!write.matchedCount)throw fail(409,'Kontot ändrades. Försök igen.');
}
module.exports={keys,hasKeys,version,site,remember,take,registration,register,authentication,authenticate};
