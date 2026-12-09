(()=>{
'use strict';
const choices=[['❤️','Älskar'],['👍','Gillar'],['👎','Ogillar'],['🎉','Firar'],['😂','Skrattar'],['😭','Ledsen'],['🤬','Arg'],['😱','Chockad'],['🔥','Grymt'],['👏','Applåd']];
const prefix='site_reaction_v1:',states=new Map(),memory=new Map(),selector='[data-reaction-type][data-reaction-id]',valid=/^(post|comment|confession):[a-f0-9]{24}$/;
let scheduled=null,polling=false,again=false,socket=null,reconnect=null,retry=1000,lastPoll=0;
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
function paint(state){
 for(const w of state.widgets){
  for(const [emoji,label] of choices){const control=w.buttons.get(emoji),n=state.data?.counts?.[emoji]||0,active=state.data?.mine===emoji;control.button.disabled=!state.data||state.busy;control.button.setAttribute('aria-pressed',String(active));control.button.setAttribute('aria-label',label+' · '+n+' reaktioner'+(active?' · Ditt val, klicka för att ta bort':''));if(control.count.textContent!==String(n)){control.count.textContent=String(n);control.count.classList.remove('reaction-count-change');void control.count.offsetWidth;control.count.classList.add('reaction-count-change');}}
  w.total.textContent=state.data?(state.data.total===1?'1 reaktion':state.data.total+' reaktioner'):'Reaktioner';
  w.status.textContent=state.error||(!state.data?'Laddar…':'');
 }
}
function burst(button,emoji){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const particle=el('span','reaction-burst',emoji);particle.setAttribute('aria-hidden','true');button.append(particle);button.classList.remove('reaction-pop');void button.offsetWidth;button.classList.add('reaction-pop');setTimeout(()=>{particle.remove();button.classList.remove('reaction-pop');},750);
}
async function vote(state,emoji,button){
 if(state.busy||!state.data)return;
 const previous=state.data,desired=previous.mine===emoji?null:emoji;
 const counts={...previous.counts};if(previous.mine)counts[previous.mine]=Math.max(0,(counts[previous.mine]||0)-1);if(desired)counts[desired]=(counts[desired]||0)+1;
 state.data={...previous,counts,mine:desired,total:Object.values(counts).reduce((a,b)=>a+b,0)};
 state.busy=true;state.error='';state.version++;paint(state);if(desired)burst(button,emoji);
 try{const [type,id]=state.key.split(':');const saved=await request('/vote/'+type+'/'+id,'PUT',{token:tokenFor(state.key,true),emoji:desired});
 if(saved.key!==state.key||saved.mine!==desired||!saved.counts||!Number.isInteger(saved.total))throw Error('Servern kunde inte bekräfta att reaktionen sparades.');
 state.data=saved;}
 catch(error){state.data=previous;state.error=error.message;}finally{state.version++;state.busy=false;paint(state);schedule();}
}
function mount(root){
 if(root.dataset.reactionMounted)return;
 const key=root.dataset.reactionType+':'+root.dataset.reactionId;if(!valid.test(key))return;
 root.dataset.reactionMounted='1';root.classList.add('reaction-widget');
 let state=states.get(key);if(!state){state={key,widgets:new Set(),data:null,busy:false,error:'',version:0};states.set(key,state);}
 const bar=el('div','reaction-bar'),heading=el('div','reaction-heading'),total=el('span','reaction-total','Reaktioner'),note=el('span','reaction-hint','Välj en emoji'),status=el('div','reaction-status');status.setAttribute('role','status');bar.setAttribute('role','group');bar.setAttribute('aria-label','Reagera på innehållet');heading.append(total,note);
 const buttons=new Map();for(const [emoji,label] of choices){const btn=el('button','reaction-button');btn.type='button';btn.disabled=true;btn.title=label;btn.setAttribute('aria-pressed','false');const symbol=el('span','reaction-emoji',emoji);symbol.setAttribute('aria-hidden','true');const count=el('span','reaction-count','0');btn.append(symbol,count);btn.onclick=()=>vote(state,emoji,btn);buttons.set(emoji,{button:btn,count});bar.append(btn);}
 root.replaceChildren(heading,bar,status);state.widgets.add({root,buttons,total,status});paint(state);schedule();connect();
}
function scan(node){if(node.nodeType!==1&&node.nodeType!==9)return;if(node.matches?.(selector))mount(node);node.querySelectorAll?.(selector).forEach(mount);}
function prune(){for(const [key,state] of states){for(const w of state.widgets)if(!w.root.isConnected)state.widgets.delete(w);if(!state.widgets.size)states.delete(key);}}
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
document.addEventListener('visibilitychange',()=>{if(document.hidden)disconnect();else{schedule();connect();}});
addEventListener('pagehide',disconnect);addEventListener('pageshow',()=>{schedule();connect();});
addEventListener('storage',e=>{if(!e.key||e.key.startsWith(prefix)){if(e.key&&!e.newValue)memory.delete(e.key.slice(prefix.length));if(!e.key)memory.clear();schedule();}});
setInterval(()=>{prune();if(!document.hidden&&states.size){connect();if(Date.now()-lastPoll>(socket?.readyState===1?30000:5000))schedule();}},5000);
scan(document);
})();
