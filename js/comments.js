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
    const form=el('form','','comment-report-form report-redesign'),name=el('input'),contact=el('input'),field=el('textarea'),button=el('button','Skicka rapport','btn btn-wine report-submit'),status=el('p','','reply-message'),hp=el('input');
    const icon=(pathData)=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');p.setAttribute('d',pathData);svg.append(p);return svg;};
    const intro=el('div','','report-intro'),introIcon=el('span','','report-intro-icon'),introText=el('div');
    introIcon.append(icon('M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M12 8v4 M12 16h.01'));introText.append(el('strong','Hjälp oss skapa en trygg miljö'),el('p','Din rapport granskas privat av elevkåren. Du behöver inte vara inloggad.'));intro.append(introIcon,introText);
    const identity=el('div','','report-section'),nameLabel=el('label','För- och efternamn *');name.id='report-name';nameLabel.htmlFor=name.id;name.name='reporterName';name.autocomplete='name';name.required=true;name.minLength=2;name.maxLength=120;name.placeholder='Ditt fullständiga namn';identity.append(nameLabel,name);
    const methods=el('fieldset','','report-methods'),legend=el('legend','Hur vill du att vi kontaktar dig? *'),options=el('div','','report-method-options');methods.append(legend,options);
    const detail=el('div','','report-section report-contact-detail'),contactLabel=el('label','Kontaktuppgift *');contact.id='report-contact';contactLabel.htmlFor=contact.id;contact.disabled=true;contact.required=true;detail.hidden=true;detail.append(contactLabel,contact);
    for(const [value,title,description,path] of [['email','E-post','Få svar via mejl','M3 5h18v14H3z M3 6l9 7 9-7'],['phone','Telefonnummer','Bli kontaktad per telefon','M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2c-3-1-6-4-7-7l2-2-2-5Z']]){
      const option=el('label','','report-method'),radio=el('input'),symbol=el('span','','report-method-icon'),copy=el('span','','report-method-copy');
      radio.type='radio';radio.name='report-contact-kind';radio.value=value;radio.required=true;symbol.append(icon(path));copy.append(el('strong',title),el('small',description));option.append(radio,symbol,copy);options.append(option);
      radio.onchange=()=>{if(!radio.checked)return;const email=value==='email';contact.value='';contact.type=email?'email':'tel';contact.autocomplete=email?'email':'tel';contact.maxLength=email?200:32;contact.minLength=email?3:6;contactLabel.textContent=email?'Din e-postadress *':'Ditt telefonnummer *';contact.placeholder=email?'namn@exempel.se':'+46 70 123 45 67';contact.disabled=false;detail.hidden=false;};
    }
    const reason=el('div','','report-section'),reasonHead=el('div','','report-reason-head'),label=el('label','Varför är kommentaren olämplig? *'),count=el('small','0 / 500','report-count');field.id='comment-report-reason';label.htmlFor=field.id;field.required=true;field.minLength=5;field.maxLength=500;field.rows=4;field.placeholder='Berätta kort vad som är olämpligt…';field.oninput=()=>count.textContent=field.value.length+' / 500';reasonHead.append(label,count);reason.append(reasonHead,field);
    hp.type='text';hp.name='website';hp.tabIndex=-1;hp.autocomplete='off';hp.className='hp';hp.setAttribute('aria-hidden','true');
    const privacy=el('div','','report-privacy'),privacyText=el('div'),privacyLink=el('a','Integritetsinformation');privacyLink.href='/integritet.html';privacy.append(icon('M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3'),privacyText);privacyText.append(el('small','Endast behöriga administratörer ser dina uppgifter. De används för att hantera rapporten och är inte verifierade.'),privacyLink);
    button.type='submit';button.append(icon('M3 11l18-8-7 18-3-7-8-3Z M11 14L21 3'));status.setAttribute('role','status');
    form.append(intro,identity,methods,detail,reason,hp,privacy,button,status);const dialog=popup('Rapportera kommentar',form,trigger);dialog.classList.add('report-dialog');
    form.onsubmit=async e=>{e.preventDefault();if(button.disabled||!form.reportValidity())return;const kind=form.querySelector('input[name="report-contact-kind"]:checked');if(!kind)return;button.disabled=true;status.textContent='Skickar rapport…';try{await accountApi.request('/api/comment-reports',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,commentId:id,reporterName:name.value,contactKind:kind.value,contactValue:contact.value,reason:field.value,website:hp.value})});const success=el('div','','report-success'),done=el('button','Stäng','btn btn-wine');done.type='button';done.onclick=()=>dialog.close();success.append(icon('M20 6 9 17l-5-5'),el('strong','Rapporten är mottagen'),el('p','Tack för att du hjälper oss hålla webbplatsen trygg.'),done);form.replaceChildren(success);}catch(error){status.textContent=error.message;}finally{button.disabled=false;}};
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
    else if(account.commentRestriction){const box=el('div','','comment-login');box.append(el('strong',account.commentRestriction.type==='ban'?'Kontot är avstängt':'Du har en aktiv skrivspärr'),el('p','Du kan läsa beslutet och överklaga under Kontostatus.'));const link=el('a','Öppna Kontostatus','btn btn-wine');link.href='/profil#kontostatus';box.append(link);compose.append(box);}
    else{const form=el('form','','comment-compose'),head=el('div','','comment-head');head.append(avatar(account),el('strong',account.name));const label=el('label','Din kommentar');label.htmlFor='comment-text';const input=document.createElement('textarea');input.id='comment-text';input.maxLength=1000;input.required=true;input.rows=4;input.placeholder='Skriv något...';
      const disclosure=el('label','','comment-consent'),check=document.createElement('input');check.type='checkbox';check.required=true;disclosure.append(check,el('span','Jag förstår att mitt namn, min klass, min profilbild och kommentaren visas offentligt. Skriv inte känsliga personuppgifter.'));
      const foot=el('div','','comment-foot'),count=el('small','0 / 1000'),button=el('button','Publicera kommentar','btn btn-wine');button.type='submit';foot.append(count,button);form.append(head,label,input,disclosure,foot);compose.append(form);input.oninput=()=>count.textContent=input.value.length+' / 1000';
      form.onsubmit=async e=>{e.preventDefault();button.disabled=true;say('');try{await accountApi.request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:input.value,publicConfirmed:check.checked})});form.reset();count.textContent='0 / 1000';await load(true);say('Din kommentar har publicerats.');}catch(error){say(error.status===401?'Du måste logga in igen för att kommentera.':error.message);}finally{button.disabled=false;}};
    }
    more.onclick=()=>load(false);load(true);
  };
})();
