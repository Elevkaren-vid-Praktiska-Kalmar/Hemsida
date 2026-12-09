(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text||'';if(cls)node.className=cls;return node;};
  const avatar=a=>{const box=el('span','','comment-avatar');if(/^\/api\/avatars\/[a-f0-9]{32}$/.test(a?.avatarUrl||'')){const img=document.createElement('img');img.src=a.avatarUrl;img.alt='';img.loading='lazy';img.decoding='async';box.append(img);}else box.textContent=(a?.name||'?').slice(0,1);return box;};
  function popup(title,body,trigger){
    const dialog=el('dialog','','comment-dialog'),head=el('div','','comment-dialog-head'),close=el('button','×','comment-dialog-close');
    close.type='button';close.setAttribute('aria-label','Stäng');const heading=el('h2',title);heading.id='comment-dialog-title';dialog.setAttribute('aria-labelledby',heading.id);head.append(heading,close);dialog.append(head,body);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(!document.querySelector('dialog[open]'))trigger?.focus();},{once:true});dialog.showModal();return dialog;
  }
  function login(trigger){const body=el('div','','comment-login');body.append(el('strong','Vill du kommentera?'),el('p','Du måste vara inloggad för att skriva en kommentar.'));const a=el('a','Logga in','btn btn-wine');a.href='/login';body.append(a);popup('Logga in',body,trigger);}
  function report(type,id,trigger){
    const form=el('form','','comment-report-form'),kindLabel=el('label','Hur vill du identifiera dig?'),kind=el('select'),contactLabel=el('label','Ditt namn'),contact=el('input'),label=el('label','Varför är kommentaren olämplig?'),field=el('textarea'),button=el('button','Skicka rapport','btn btn-wine'),status=el('p','','reply-message'),hp=el('input');
    kind.id='report-kind';kindLabel.htmlFor=kind.id;
    for(const [value,name] of [['name','Namn'],['email','E-post'],['phone','Telefonnummer']]){const opt=el('option',name);opt.value=value;kind.append(opt);}
    contact.id='report-contact';contactLabel.htmlFor=contact.id;contact.required=true;
    function contactMode(){const k=kind.value;contact.type=k==='email'?'email':k==='phone'?'tel':'text';contact.autocomplete=k==='email'?'email':k==='phone'?'tel':'name';contact.maxLength=k==='name'?120:k==='phone'?32:200;contact.minLength=k==='name'?2:k==='phone'?6:3;contactLabel.textContent=k==='email'?'Din e-postadress':k==='phone'?'Ditt telefonnummer':'Ditt namn';contact.placeholder=k==='email'?'namn@exempel.se':k==='phone'?'+46 …':'För- och efternamn';}
    kind.onchange=()=>{contact.value='';contactMode();};contactMode();
    hp.type='text';hp.name='website';hp.tabIndex=-1;hp.autocomplete='off';hp.className='hp';hp.setAttribute('aria-hidden','true');
    field.id='comment-report-reason';label.htmlFor=field.id;field.required=true;field.minLength=5;field.maxLength=500;field.rows=4;field.placeholder='Beskriv kort vad som är olämpligt…';button.type='submit';status.setAttribute('role','status');
    const info=el('small','Ingen inloggning behövs. Ange bara en uppgift. Om du väljer namn kan vi inte kontakta dig direkt. Uppgifterna visas endast för behöriga administratörer och är inte verifierade.');
    const privacy=el('a','Så hanterar vi dina uppgifter');privacy.href='/integritet.html';
    form.append(info,kindLabel,kind,contactLabel,contact,label,field,hp,el('small','Undvik onödiga eller känsliga personuppgifter. Rapporten är privat.'),privacy,button,status);popup('Rapportera kommentar',form,trigger);
    form.onsubmit=async e=>{e.preventDefault();if(button.disabled||!form.reportValidity())return;button.disabled=true;status.textContent='Skickar rapport…';try{await accountApi.request('/api/comment-reports',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,commentId:id,contactKind:kind.value,contactValue:contact.value,reason:field.value,website:hp.value})});form.replaceChildren(el('p','Tack! Din rapport har skickats för granskning.'));}catch(error){status.textContent=error.message;}finally{button.disabled=false;}};
  }
  // A deliberate long press opens options, while scrolling and ordinary taps
  // (especially heart/emoji clicks) never trigger the menu.
  function bindLongPress(row,open){
    let timer=null,active=null,fired=false;
    const interactive=e=>!!e.target.closest?.('button,a,input,textarea,select,summary,[contenteditable="true"],.reaction-widget');
    const cancel=()=>{if(timer!==null)clearTimeout(timer);timer=null;active=null;};
    row.tabIndex=0;row.setAttribute('aria-label','Kommentar. Håll ned, högerklicka eller tryck Enter för alternativ.');
    row.addEventListener('pointerdown',e=>{
      fired=false;cancel();if(!e.isPrimary||e.button!==0||interactive(e))return;
      active={id:e.pointerId,x:e.clientX,y:e.clientY};
      timer=setTimeout(()=>{timer=null;if(!active||!row.isConnected)return;active=null;fired=true;open();},550);
    });
    row.addEventListener('pointermove',e=>{if(active&&active.id===e.pointerId&&Math.hypot(e.clientX-active.x,e.clientY-active.y)>10)cancel();});
    for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture'])row.addEventListener(name,cancel);
    row.addEventListener('contextmenu',e=>{if(interactive(e))return;e.preventDefault();cancel();if(!fired)open();fired=false;});
    row.addEventListener('click',e=>{if(fired){e.preventDefault();e.stopPropagation();fired=false;}},true);
    row.addEventListener('keydown',e=>{if(e.target!==row||!['Enter',' ','ContextMenu'].includes(e.key)&&!(e.shiftKey&&e.key==='F10'))return;e.preventDefault();cancel();open();});
  }
  function options(row,c,type,remove,account){
    let dialog=null;
    bindLongPress(row,()=>{
      if(dialog?.open)return;
      const body=el('div','','comment-action-sheet'),preview=el('p',c.body,'comment-action-preview'),button=el('button',c.own?'Radera kommentar':'Rapportera kommentar','comment-sheet-action danger'),cancel=el('button','Avbryt','comment-sheet-action');
      button.type=cancel.type='button';body.append(preview,button,cancel);dialog=popup('Kommentaralternativ',body,row);dialog.classList.add('comment-options-dialog');cancel.onclick=()=>dialog.close();
      button.onclick=()=>{dialog.close();if(c.own)remove();else report(type,c.id,row);};
    });
  }
  function relativeTime(value){
    const date=new Date(value),minutes=Math.max(0,Math.floor((Date.now()-date.getTime())/60000));
    if(!Number.isFinite(minutes))return '';
    if(minutes<1)return 'Nu';if(minutes<60)return minutes+' min';if(minutes<1440)return Math.floor(minutes/60)+' t';if(minutes<10080)return Math.floor(minutes/1440)+' d';
    return date.toLocaleDateString('sv-SE',{day:'numeric',month:'short',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
  }
  function renderComment(c,type,remove,account){
    const row=el('article','',(type==='news'?'comment-card':'reply-card')+' social-comment'),content=el('div','','social-comment-content'),meta=el('div','','social-comment-meta'),date=el('time',relativeTime(c.createdAt),'social-comment-time');
    if(Number.isFinite(new Date(c.createdAt).getTime())){date.dateTime=new Date(c.createdAt).toISOString();date.title=new Date(c.createdAt).toLocaleString('sv-SE');}
    meta.append(el('strong',c.author?.name||'Användare'),date);
    if(c.author?.schoolClass)meta.append(el('span',c.author.schoolClass,'social-comment-class'));
    content.append(meta,el('p',c.body,'social-comment-text'));
    row.append(avatar(c.author),content);
    if(c.hidden)content.append(el('small','Dold av moderator · Endast du och moderatorer kan se den.','comment-hidden'));
    else{
      const heart=el('div','','comment-heart-widget');heart.dataset.reactionType=type==='news'?'comment':'confession-comment';heart.dataset.reactionId=c.id;heart.dataset.reactionHeart='true';row.append(heart);
      // News comments retain the existing emoji picker in addition to the heart.
      if(type==='news'){const reactions=el('div','','comment-reactions');reactions.dataset.reactionType='comment';reactions.dataset.reactionId=c.id;content.append(reactions);}
    }
    if(c.own||!c.hidden)options(row,c,type,remove,account);
    return row;
  }
  window.commentActions={login,renderComment,bindLongPress};
  window.initArticleComments=function(slug,account){
    const section=$('comments-section'),list=$('comments-list'),compose=$('comments-compose'),more=$('comments-more'),status=$('comments-status');
    if(!section)return;section.hidden=false;
    const url='/api/posts/'+encodeURIComponent(slug)+'/comments';let page=0,busy=false;
    const say=message=>{status.textContent=message;};
    function render(c){return renderComment(c,'news',async()=>{if(!confirm('Radera din kommentar permanent?'))return;try{await accountApi.request('/api/comments/'+encodeURIComponent(c.id),{method:'DELETE'});await load(true);say('Din kommentar har raderats.');}catch(error){say(error.message);}},!!account?.id);}
    async function load(reset){if(busy)return;busy=true;more.disabled=true;const next=reset?1:page+1;try{const data=await accountApi.request(url+'?page='+next);page=next;if(reset)list.replaceChildren();for(const c of data.comments)list.append(render(c));if(!list.children.length)list.append(el('p','Inga kommentarer ännu. Bli först att kommentera!','comment-empty'));more.hidden=!data.hasMore;}catch(error){say(error.message);}finally{busy=false;more.disabled=false;}}
    if(!account?.id){const card=el('div','','comment-login');card.append(el('strong','Vill du kommentera?'),el('p','Du måste vara inloggad för att skriva en kommentar.'));const link=el('button','Logga in','btn btn-wine');link.type='button';link.onclick=()=>login(link);card.append(link);compose.append(card);}
    else{const form=el('form','','comment-compose'),head=el('div','','comment-head');head.append(avatar(account),el('strong',account.name));const label=el('label','Din kommentar');label.htmlFor='comment-text';const input=document.createElement('textarea');input.id='comment-text';input.maxLength=1000;input.required=true;input.rows=4;input.placeholder='Skriv något...';
      const disclosure=el('label','','comment-consent'),check=document.createElement('input');check.type='checkbox';check.required=true;disclosure.append(check,el('span','Jag förstår att mitt namn, min klass, min profilbild och kommentaren visas offentligt. Skriv inte känsliga personuppgifter.'));
      const foot=el('div','','comment-foot'),count=el('small','0 / 1000'),button=el('button','Publicera kommentar','btn btn-wine');button.type='submit';foot.append(count,button);form.append(head,label,input,disclosure,foot);compose.append(form);input.oninput=()=>count.textContent=input.value.length+' / 1000';
      form.onsubmit=async e=>{e.preventDefault();button.disabled=true;say('');try{await accountApi.request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:input.value,publicConfirmed:check.checked})});form.reset();count.textContent='0 / 1000';await load(true);say('Din kommentar har publicerats.');}catch(error){say(error.status===401?'Du måste logga in igen för att kommentera.':error.message);}finally{button.disabled=false;}};
    }
    more.onclick=()=>load(false);load(true);
  };
})();
