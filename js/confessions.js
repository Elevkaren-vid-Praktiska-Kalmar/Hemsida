(()=>{
'use strict';
const $=id=>document.getElementById(id),form=$('confession-form'),input=$('confession-text'),count=$('confession-count'),result=$('confession-result'),list=$('confession-list'),status=$('confession-feed-status'),select=$('confession-month'),more=$('confession-more');
let page=0,month='',busy=false,sending=false;
const dialog=$('confession-dialog'),open=$('confession-open'),close=$('confession-close');
open.onclick=()=>{if(!dialog.open){dialog.showModal();input.focus();}};
close.onclick=()=>{if(!sending)dialog.close();};
dialog.addEventListener('cancel',e=>{if(sending)e.preventDefault();});
dialog.addEventListener('close',()=>open.focus());
dialog.addEventListener('click',e=>{if(e.target!==dialog||sending)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();});
const el=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value||'';if(cls)n.className=cls;return n;};
function period(key){const [y,m]=key.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate(),name=new Intl.DateTimeFormat('sv-SE',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,15)));return '1–'+last+' '+name+' '+y;}
let profilePromise,viewerKnown=false,viewer=null;
function getProfile(){if(viewerKnown)return Promise.resolve(viewer);return profilePromise||(profilePromise=accountApi.request('/api/auth/me').catch(e=>{profilePromise=null;if(e.status===401)return null;throw e;}));}
function replyAvatar(a){const node=el('span','','reply-avatar');if(/^\/api\/avatars\/[a-f0-9]{32}$/.test(a?.avatarUrl||'')){const img=el('img');img.src=a.avatarUrl;img.alt='';img.loading='lazy';node.append(img);}else node.textContent=(a?.name||'?').slice(0,1).toUpperCase();return node;}
function replyIdentity(a,date){const head=el('div','','reply-identity'),who=el('div','','reply-who');who.append(el('strong',a?.name||'Användare'),el('small',[a?.schoolClass,date?new Date(date).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'}):''].filter(Boolean).join(' · ')));head.append(replyAvatar(a),who);return head;}
function replies(c){
 const root=el('section','','confession-replies'),actions=el('div','','reply-actions'),toggle=el('button','','reply-toggle'),panel=el('div','','reply-panel'),composer=el('div','','reply-composer'),rows=el('div','','reply-list'),message=el('p','','reply-message'),loadMore=el('button','Visa fler kommentarer','btn btn-outline-dark'),counter=el('span','Svara','reply-toggle-label'),feedback=el('p','','reply-message reply-feedback'),preview=el('div','','reply-preview'),expand=el('button','','reply-expand'),collapse=el('button','Dölj kommentarer','reply-collapse');
 toggle.type='button';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','replies-'+c.id);panel.id='replies-'+c.id;panel.hidden=true;loadMore.type='button';loadMore.hidden=true;message.setAttribute('role','status');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');path.setAttribute('d','M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2-4.1a8.5 8.5 0 1 1 14.5-4.4Z');svg.append(path);toggle.append(svg,counter);
 actions.append(toggle);expand.type='button';expand.hidden=true;expand.setAttribute('aria-expanded','false');expand.setAttribute('aria-controls',panel.id);composer.hidden=true;collapse.type='button';panel.append(composer,message,rows,loadMore,collapse);feedback.setAttribute('role','status');root.append(actions,preview,expand,feedback,panel);
 const url='/api/confessions/'+encodeURIComponent(c.id)+'/comments';let page=0,loading=false,saving=false,loaded=false,signedIn=false,wantReply=false,previewBusy=false,previewData=c.replyPreview||null;
 function commentRow(comment){
  return window.commentActions.renderComment(comment,'confession',async()=>{if(saving||!confirm('Radera din kommentar permanent?'))return;saving=true;try{await accountApi.request(url+'/'+encodeURIComponent(comment.id),{method:'DELETE'});if(!panel.hidden)await load(true);else await loadPreview();announce('Din kommentar har raderats.');}catch(e){announce(e.message);}finally{saving=false;}},signedIn);
 }
 function announce(text){message.textContent=panel.hidden?'':text;feedback.textContent=panel.hidden?text:'';}
 async function buildComposer(data){
  // A background response must not erase a reply the visitor has started typing.
  if(data.signedIn&&data.canReply&&!data.ownComment&&wantReply&&composer.querySelector('form')){composer.hidden=false;return;}
  composer.replaceChildren();composer.hidden=true;
  if(!data.signedIn){composer.hidden=true;if(wantReply)window.commentActions.login(toggle);return;}
  if(data.ownComment){composer.hidden=!wantReply&&data.ownComment.hidden;composer.append(el('p','Du har redan svarat. Du kan ha en kommentar per confession.','reply-limit'),commentRow(data.ownComment));return;}
  if(!data.canReply||!wantReply)return;composer.hidden=false;
  const account=await getProfile();if(!account){composer.append(el('p','Logga in igen för att svara.'));return;}
  const form=el('form','','reply-form'),field=el('textarea'),label=el('label','Din kommentar'),disclosure=el('label','','comment-consent'),check=el('input'),foot=el('div','','comment-foot'),count=el('small','0 / 1000'),submit=el('button','Publicera kommentar','btn btn-wine');
  field.id='reply-text-'+c.id;label.htmlFor=field.id;field.required=true;field.maxLength=1000;field.rows=3;field.placeholder='Skriv ett vänligt svar…';check.type='checkbox';check.required=true;submit.type='submit';disclosure.append(check,el('span','Jag förstår att mitt namn, min klass, min profilbild och kommentaren visas offentligt. Skriv inte känsliga uppgifter eller kränkningar.'));
  foot.append(count,submit);form.append(replyIdentity(account),label,field,disclosure,foot);composer.append(form);field.oninput=()=>count.textContent=field.value.length+' / 1000';
  form.onsubmit=async e=>{e.preventDefault();if(saving||!form.reportValidity())return;saving=true;submit.disabled=true;message.textContent='Skickar…';try{await accountApi.request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:field.value,publicConfirmed:check.checked})});await load(true);message.textContent='Din kommentar har publicerats.';}catch(error){if(error.status===409){await load(true);message.textContent=error.message;}else message.textContent=error.status===401?'Du måste logga in igen för att svara.':error.message;}finally{saving=false;submit.disabled=false;}};
 }
 async function load(reset){
  if(loading){await loading;if(reset)return load(true);return;}
  let finish;loading=new Promise(resolve=>{finish=resolve;});loadMore.disabled=true;const next=reset?1:page+1;message.textContent='Laddar kommentarer…';
  try{const data=await accountApi.request(url+'?page='+next);signedIn=data.signedIn;applyPreview(data);if(reset){await buildComposer(data);rows.replaceChildren();}page=next;for(const comment of data.comments)rows.append(commentRow(comment));loaded=true;counter.textContent='Svara';toggle.setAttribute('aria-label',data.total?'Svara · '+data.total+' kommentarer':'Svara');loadMore.hidden=!data.hasMore;message.textContent=data.total?'':'Inga offentliga kommentarer ännu.';preview.hidden=!panel.hidden;
  }catch(error){message.textContent=error.message;loadMore.hidden=false;loadMore.textContent='Försök igen';}finally{loading=false;loadMore.disabled=false;finish();}
 }
 function updateExpand(){const remaining=Math.max(0,(previewData?.total||0)-1);expand.hidden=!panel.hidden||remaining===0;expand.textContent='Visa '+remaining+' svar till';expand.setAttribute('aria-expanded','false');collapse.hidden=panel.hidden;}
 function applyPreview(data){
  previewData=data;signedIn=data.signedIn;const key=JSON.stringify([data.signedIn,data.topComment?.id,data.topComment?.body,data.topComment?.author,data.topComment?.own]);
  if(preview.dataset.key!==key){preview.dataset.key=key;preview.replaceChildren();if(data.topComment){preview.append(el('small','Mest gillade kommentaren','reply-preview-label'),commentRow(data.topComment));}}
  updateExpand();
 }
 async function loadPreview(){
  if(previewBusy||!root.isConnected)return;previewBusy=true;
  try{applyPreview(await accountApi.request(url+'?preview=1'));}catch(error){if(!previewData)feedback.textContent='Kommentarer kunde inte laddas.';}finally{previewBusy=false;}
 }
 async function showAll(reply=false){
  if(loading)return;feedback.textContent='';wantReply=reply;panel.hidden=false;toggle.setAttribute('aria-expanded','true');updateExpand();composer.hidden=!reply;
  // Render the reply form using the already-loaded preview, without waiting on the list.
  if(reply&&previewData){await buildComposer(previewData);composer.querySelector('textarea')?.focus();}
  if(!loaded){await load(true);}else{if(!reply)await buildComposer(previewData||{});preview.hidden= !panel.hidden;}
  if(reply&&!panel.hidden)composer.querySelector('textarea')?.focus();
 }
 toggle.onclick=async()=>{try{const account=await getProfile();if(!account){window.commentActions.login(toggle);return;}if(account.commentRestriction){panel.hidden=false;composer.hidden=false;composer.replaceChildren(el('strong',account.commentRestriction.type==='ban'?'Kontot är avstängt':'Du har en aktiv skrivspärr'),el('p','Du kan läsa beslutet och överklaga under Kontostatus.'));const link=el('a','Öppna Kontostatus','btn btn-wine');link.href='/profil#kontostatus';composer.append(link);toggle.setAttribute('aria-expanded','true');updateExpand();return;}if(!panel.hidden&&wantReply){closePanel();return;}await showAll(true);}catch(error){feedback.textContent=error.message;}};
 function closePanel(){panel.hidden=true;preview.hidden=false;toggle.setAttribute('aria-expanded','false');updateExpand();}
 expand.onclick=()=>showAll(false);collapse.onclick=closePanel;
 loadMore.onclick=()=>{loadMore.textContent='Visa fler kommentarer';load(!loaded);};root.refreshPreview=loadPreview;
 if(previewData)applyPreview(previewData);else queueMicrotask(loadPreview);
 return root;
}
function render(c){const card=el('article','','confession-card'),top=el('div','','confession-card-top'),time=el('time',new Date(c.publishedAt).toLocaleDateString('sv-SE',{day:'numeric',month:'long',timeZone:'Europe/Stockholm'}));time.dateTime=c.publishedAt;top.append(el('span','❝','confession-quote'),el('span','Anonym confession','confession-anon'),time);const reactions=el('div','','confession-reactions');reactions.dataset.reactionType='confession';reactions.dataset.reactionId=c.id;const reply=replies(c);const actions=reply.querySelector('.reply-actions');actions.prepend(reactions);card.append(top,el('p',c.body,'confession-body'),reply);return card;}
async function load(reset=false){
 if(busy)return;busy=true;select.disabled=true;more.disabled=true;status.textContent='Laddar texter…';
 const next=reset?1:page+1;try{const data=await accountApi.request('/api/confessions?withComments=1&page='+next+(month?'&month='+encodeURIComponent(month):''));
 if(Object.hasOwn(data,'viewer')){viewerKnown=true;viewer=data.viewer;}month=data.month;page=data.page;select.replaceChildren();for(const key of data.months){const opt=el('option',period(key)+(key===data.currentMonth?' · Pågående':''));opt.value=key;select.append(opt);}if(!data.months.includes(month)){const opt=el('option',period(month));opt.value=month;select.append(opt);}select.value=month;
 if(reset)list.replaceChildren();for(const c of data.items)list.append(render(c));status.textContent=data.total?data.total+' publicerade texter · '+period(month):'Inga publicerade texter för denna period ännu.';more.hidden=page>=data.pages;
 }catch(error){status.textContent='Kunde inte hämta texterna: '+error.message;more.hidden=false;more.textContent='Försök igen';}finally{busy=false;select.disabled=false;more.disabled=false;}
}
select.onchange=()=>{month=select.value;page=0;list.replaceChildren();more.textContent='Visa fler texter';load(true);};more.onclick=()=>{more.textContent='Visa fler texter';load(page===0);};
input.oninput=()=>count.textContent=input.value.length+' / 1000';
form.onsubmit=async e=>{e.preventDefault();if(sending||!form.reportValidity())return;const btn=form.querySelector('button[type=submit]');sending=true;close.disabled=true;btn.disabled=true;result.hidden=true;try{await accountApi.request('/api/confessions',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:input.value,confirmed:form.elements.confirmed.checked,website:form.elements.website.value})});form.reset();count.textContent='0 / 1000';result.className='confession-result success';result.textContent='Tack! Din text väntar nu på granskning. Den syns först om en moderator godkänner den.';}catch(error){result.className='confession-result error';result.textContent=error.message;}finally{sending=false;close.disabled=false;btn.disabled=false;result.hidden=false;result.focus();}};
const refreshTimers=new WeakMap();document.addEventListener('reaction-saved',e=>{if(!e.detail?.key?.startsWith('confession-comment:'))return;const id=e.detail.key.split(':')[1];for(const widget of list.querySelectorAll('[data-reaction-type="confession-comment"]')){if(widget.dataset.reactionId!==id)continue;const root=widget.closest('.confession-replies');if(!root)continue;clearTimeout(refreshTimers.get(root));refreshTimers.set(root,setTimeout(()=>root.refreshPreview?.(),250));}});
load(true);
})();
