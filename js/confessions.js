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
function render(c){const card=el('article','','confession-card'),top=el('div','','confession-card-top'),time=el('time',new Date(c.publishedAt).toLocaleDateString('sv-SE',{day:'numeric',month:'long',timeZone:'Europe/Stockholm'}));time.dateTime=c.publishedAt;top.append(el('span','❝','confession-quote'),el('span','Anonym confession','confession-anon'),time);const reactions=el('div','','confession-reactions');reactions.dataset.reactionType='confession';reactions.dataset.reactionId=c.id;card.append(top,el('p',c.body,'confession-body'),reactions);return card;}
async function load(reset=false){
 if(busy)return;busy=true;select.disabled=true;more.disabled=true;status.textContent='Laddar texter…';
 const next=reset?1:page+1;try{const data=await accountApi.request('/api/confessions?page='+next+(month?'&month='+encodeURIComponent(month):''),{credentials:'omit'});
 month=data.month;page=data.page;select.replaceChildren();for(const key of data.months){const opt=el('option',period(key)+(key===data.currentMonth?' · Pågående':''));opt.value=key;select.append(opt);}if(!data.months.includes(month)){const opt=el('option',period(month));opt.value=month;select.append(opt);}select.value=month;
 if(reset)list.replaceChildren();for(const c of data.items)list.append(render(c));status.textContent=data.total?data.total+' publicerade texter · '+period(month):'Inga publicerade texter för denna period ännu.';more.hidden=page>=data.pages;
 }catch(error){status.textContent='Kunde inte hämta texterna: '+error.message;more.hidden=false;more.textContent='Försök igen';}finally{busy=false;select.disabled=false;more.disabled=false;}
}
select.onchange=()=>{month=select.value;page=0;list.replaceChildren();more.textContent='Visa fler texter';load(true);};more.onclick=()=>{more.textContent='Visa fler texter';load(page===0);};
input.oninput=()=>count.textContent=input.value.length+' / 1000';
form.onsubmit=async e=>{e.preventDefault();if(sending||!form.reportValidity())return;const btn=form.querySelector('button[type=submit]');sending=true;close.disabled=true;btn.disabled=true;result.hidden=true;try{await accountApi.request('/api/confessions',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:input.value,confirmed:form.elements.confirmed.checked,website:form.elements.website.value})});form.reset();count.textContent='0 / 1000';result.className='confession-result success';result.textContent='Tack! Din text väntar nu på granskning. Den syns först om en moderator godkänner den.';}catch(error){result.className='confession-result error';result.textContent=error.message;}finally{sending=false;close.disabled=false;btn.disabled=false;result.hidden=false;result.focus();}};
load(true);
})();
