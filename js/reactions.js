(()=>{
'use strict';
const choices=[['❤️','Älskar'],['👍','Gillar'],['👎','Ogillar'],['🎉','Firar'],['😂','Skrattar'],['😭','Ledsen'],['🤬','Arg'],['😱','Chockad'],['🔥','Grymt'],['👏','Applåd']];
const prefix='site_reaction_v1:',states=new Map(),memory=new Map(),selector='[data-reaction-type][data-reaction-id]',valid=/^(post|comment|confession|confession-comment):[a-f0-9]{24}$/;
let scheduled=null,polling=false,again=false,socket=null,reconnect=null,retry=1000,lastPoll=0,openPicker=null,nextPickerId=0;
function tokenFor(key,create=false){
 let token;try{token=localStorage.getItem(prefix+key);}catch{}if(!/^[a-f0-9]{32}$/.test(token||''))token=memory.get(key);
 if(!token&&create){token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');memory.set(key,token);try{localStorage.setItem(prefix+key,token);}catch{}}
 return token||null;
}
async function request(path,method,body){
 const res=await fetch('/api/reactions'+path,{method,credentials:'omit',cache:'no-store',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined,headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(body)});
 let data;try{data=JSON.parse((await res.text()).replace(/^\uFEFF/,'').trim());}catch{throw Error('Kunde inte hämta reaktioner.');}
 if(!res.ok)throw Error(data.error||'Reaktionen kunde inte sparas.');return data;
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function topReactions(counts){return choices.map(([emoji,label],i)=>({emoji,label,count:Number(counts?.[emoji])||0,i})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count||a.i-b.i).slice(0,3);}
function togglePicker(w,show,focus=false){
 if(show&&openPicker&&openPicker!==w)togglePicker(openPicker,false);
 w.picker.hidden=!show;w.trigger.setAttribute('aria-expanded',String(show));
 if(show){openPicker=w;if(focus){const first=[...w.buttons.values()].find(c=>!c.button.disabled);first?.button.focus();}}
 else {if(openPicker===w)openPicker=null;if(focus)w.trigger.focus();}
}
function paint(state){
 for(const w of state.widgets){
  if(w.heart){const active=state.data?.mine==='❤️',n=state.data?.counts?.['❤️']||0;w.trigger.disabled=!state.data||state.busy;w.trigger.setAttribute('aria-pressed',String(active));w.trigger.setAttribute('aria-label',(active?'Ta bort gilla':'Gilla kommentar')+' · '+n);w.count.textContent=n?String(n):'';w.status.textContent=state.error||'';continue;}
  for(const [emoji,label] of choices){const control=w.buttons.get(emoji),n=state.data?.counts?.[emoji]||0,active=state.data?.mine===emoji;control.button.disabled=!state.data||state.busy;control.button.setAttribute('aria-pressed',String(active));control.button.setAttribute('aria-label',label+' · '+n+' reaktioner'+(active?' · Ditt val, klicka för att ta bort':''));if(control.count.textContent!==String(n)){control.count.textContent=String(n);control.count.classList.remove('reaction-count-change');void control.count.offsetWidth;control.count.classList.add('reaction-count-change');}}
  const top=topReactions(state.data?.counts),signature=JSON.stringify([top.map(x=>[x.emoji,x.count]),state.data?.mine]);
  if(w.signature!==signature){w.signature=signature;w.summary.replaceChildren();for(const item of top){const chip=el('button','reaction-top-chip'+(state.data?.mine===item.emoji?' is-mine':''));chip.type='button';chip.title=item.label+' · '+item.count;chip.setAttribute('aria-label',chip.title);chip.setAttribute('aria-pressed',String(state.data?.mine===item.emoji));chip.onclick=()=>vote(state,item.emoji,w);chip.append(el('span','reaction-emoji',item.emoji),el('span','reaction-count',String(item.count)));w.summary.append(chip);}}
  w.summary.querySelectorAll('button').forEach(button=>button.disabled=state.busy||!state.data);
  w.summary.hidden=top.length===0;
  w.total.textContent=state.data?(state.data.total===1?'1 reaktion':state.data.total+' reaktioner'):'Reaktioner';
  w.trigger.setAttribute('aria-label',state.data?.mine?'Ändra din reaktion '+state.data.mine:'Lägg till reaktion');
  w.trigger.classList.toggle('is-mine',!!state.data?.mine);
  w.status.textContent=state.error||(!state.data?'Laddar…':'');
 }
}
function burst(button,emoji){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const particle=el('span','reaction-burst',emoji);particle.setAttribute('aria-hidden','true');button.append(particle);button.classList.remove('reaction-pop');void button.offsetWidth;button.classList.add('reaction-pop');setTimeout(()=>{particle.remove();button.classList.remove('reaction-pop');},750);
}
async function vote(state,emoji,w){
 if(state.busy||!state.data)return;
 const previous=state.data,desired=previous.mine===emoji?null:emoji;
 const counts={...previous.counts};if(previous.mine)counts[previous.mine]=Math.max(0,(counts[previous.mine]||0)-1);if(desired)counts[desired]=(counts[desired]||0)+1;
 state.data={...previous,counts,mine:desired,total:Object.values(counts).reduce((a,b)=>a+b,0)};
 state.busy=true;state.error='';state.version++;if(w.picker)togglePicker(w,false,true);paint(state);if(desired)burst(w.trigger,emoji);
 try{const [type,id]=state.key.split(':');const saved=await request('/vote/'+type+'/'+id,'PUT',{token:tokenFor(state.key,true),emoji:desired});
 if(saved.key!==state.key||saved.mine!==desired||!saved.counts||!Number.isInteger(saved.total))throw Error('Servern kunde inte bekräfta att reaktionen sparades.');
 state.data=saved;document.dispatchEvent(new CustomEvent('reaction-saved',{detail:{key:state.key}}));}
 catch(error){state.data=previous;state.error=error.message;}finally{state.version++;state.busy=false;paint(state);schedule();}
}
function reactionFace(){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),face=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','reaction-add-emoji');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 face.setAttribute('fill','currentColor');face.setAttribute('fill-rule','evenodd');
 face.setAttribute('d','M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21ZM8.5 6.7a1.35 1.6 0 1 0 0 3.2 1.35 1.6 0 0 0 0-3.2Zm7 0a1.35 1.6 0 1 0 0 3.2 1.35 1.6 0 0 0 0-3.2ZM5.2 12.4Q12 14.5 18.8 12.4Q19.5 12.2 19.3 13Q18.4 19 12 19Q5.6 19 4.7 13Q4.5 12.2 5.2 12.4ZM6.5 14.1Q12 15.6 17.5 14.1Q16.5 16.4 12 16.4Q7.5 16.4 6.5 14.1Z');
 svg.append(face);return svg;
}
function mount(root){
 if(root.dataset.reactionMounted)return;
 const key=root.dataset.reactionType+':'+root.dataset.reactionId;if(!valid.test(key))return;
 root.dataset.reactionMounted='1';root.classList.add('reaction-widget');
 let state=states.get(key);if(!state){state={key,widgets:new Set(),data:null,busy:false,error:'',version:0};states.set(key,state);}
 if(root.dataset.reactionHeart==='true'){
  const trigger=el('button','comment-heart'),count=el('span','comment-heart-count'),status=el('span','reaction-status');
  trigger.type='button';trigger.title='Gilla kommentar';trigger.disabled=true;trigger.setAttribute('aria-pressed','false');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d','M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l8.9 8.4 8.9-8.4a5.5 5.5 0 0 0-.1-7.8Z');svg.append(path);trigger.append(svg,count);status.setAttribute('role','status');
  const w={root,heart:true,trigger,count,status};trigger.onclick=()=>vote(state,'❤️',w);root.replaceChildren(trigger,status);state.widgets.add(w);paint(state);schedule();connect();return;
 }
 const compact=el('div','reaction-compact'),trigger=el('button','reaction-add'),summary=el('div','reaction-summary'),picker=el('div','reaction-picker'),bar=el('div','reaction-bar'),heading=el('div','reaction-heading'),total=el('span','reaction-total','Reaktioner'),note=el('span','reaction-hint','Välj en emoji'),status=el('div','reaction-status');
 trigger.type='button';trigger.title='Lägg till eller ändra reaktion';trigger.setAttribute('aria-label','Lägg till reaktion');trigger.setAttribute('aria-expanded','false');
 const pickerId='reaction-picker-'+(++nextPickerId);picker.id=pickerId;trigger.setAttribute('aria-controls',pickerId);picker.hidden=true;summary.hidden=true;summary.setAttribute('aria-label','De mest populära reaktionerna');
 const smile=reactionFace(),plus=el('span','reaction-add-plus','+');smile.setAttribute('aria-hidden','true');plus.setAttribute('aria-hidden','true');trigger.append(smile,plus);
 status.setAttribute('role','status');bar.setAttribute('role','group');bar.setAttribute('aria-label','Reagera på innehållet');heading.append(total,note);compact.append(trigger,summary);picker.append(heading,bar);
 const w={root,trigger,summary,picker,total,status,buttons:null,signature:null};
 trigger.onclick=()=>togglePicker(w,picker.hidden,true);
 const buttons=new Map();for(const [emoji,label] of choices){const btn=el('button','reaction-button');btn.type='button';btn.disabled=true;btn.title=label;btn.setAttribute('aria-pressed','false');const symbol=el('span','reaction-emoji',emoji);symbol.setAttribute('aria-hidden','true');const count=el('span','reaction-count','0');btn.append(symbol,count);btn.onclick=()=>vote(state,emoji,w);buttons.set(emoji,{button:btn,count});bar.append(btn);}
 w.buttons=buttons;root.replaceChildren(compact,picker,status);state.widgets.add(w);paint(state);schedule();connect();
}
function scan(node){if(node.nodeType!==1&&node.nodeType!==9)return;if(node.matches?.(selector))mount(node);node.querySelectorAll?.(selector).forEach(mount);}
function prune(){for(const [key,state] of states){for(const w of state.widgets)if(!w.root.isConnected){if(openPicker===w)openPicker=null;state.widgets.delete(w);}if(!state.widgets.size)states.delete(key);}}
function schedule(){if(scheduled!==null)return;scheduled=setTimeout(()=>{scheduled=null;refresh();},150);}
async function refresh(){
 if(polling){again=true;return;}prune();if(document.hidden||!states.size)return;polling=true;lastPoll=Date.now();
 try{const all=[...states.values()].filter(s=>!s.busy);for(let i=0;i<all.length;i+=40){const batch=all.slice(i,i+40),versions=new Map(batch.map(s=>[s.key,s.version]));const items=batch.map(s=>{const [type,id]=s.key.split(':');return {type,id,token:tokenFor(s.key)};});
  try{const data=await request('/read','POST',{items});for(const s of batch){if(states.get(s.key)!==s||s.busy||s.version!==versions.get(s.key))continue;const value=data.items?.[s.key];s.data=value||null;s.error=value?'':'Innehållet är inte längre tillgängligt.';paint(s);}}
  catch(error){for(const s of batch)if(states.get(s.key)===s&&!s.busy&&s.version===versions.get(s.key)){s.error=error.message;paint(s);}}
 }}finally{polling=false;if(again){again=false;schedule();}}
}
function connect(){
 prune();if(socket||reconnect||document.hidden||!states.size||!('WebSocket' in window))return;
 try{const url=new URL('/api/reactions/live',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';const ws=new WebSocket(url);socket=ws;
 ws.onopen=()=>{retry=1000;schedule();};
 ws.onmessage=e=>{try{const {key}=JSON.parse(e.data);if(states.has(key))schedule();}catch{}};
 ws.onerror=()=>ws.close();ws.onclose=()=>{if(socket!==ws)return;socket=null;if(!document.hidden){reconnect=setTimeout(()=>{reconnect=null;connect();},retry);retry=Math.min(30000,retry*2);}};
 }catch{reconnect=setTimeout(()=>{reconnect=null;connect();},30000);}
}
function disconnect(){if(reconnect!==null){clearTimeout(reconnect);reconnect=null;}if(socket){const ws=socket;socket=null;try{ws.close();}catch{}}}
new MutationObserver(records=>{let removed=false;for(const record of records){if(record.removedNodes.length)removed=true;for(const node of record.addedNodes)scan(node);}if(removed){prune();if(!states.size)disconnect();}}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('click',e=>{if(openPicker&&!openPicker.root.contains(e.target))togglePicker(openPicker,false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openPicker){e.preventDefault();togglePicker(openPicker,false,true);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)disconnect();else{schedule();connect();}});
addEventListener('pagehide',disconnect);addEventListener('pageshow',()=>{schedule();connect();});
addEventListener('storage',e=>{if(!e.key||e.key.startsWith(prefix)){if(e.key&&!e.newValue)memory.delete(e.key.slice(prefix.length));if(!e.key)memory.clear();schedule();}});
setInterval(()=>{prune();if(!document.hidden&&states.size){connect();if(Date.now()-lastPoll>(socket?.readyState===1?30000:5000))schedule();}},5000);
scan(document);
})();
