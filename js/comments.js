(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text||'';if(cls)node.className=cls;return node;};
  const avatar=a=>{const box=el('span','','comment-avatar');if(/^\/api\/avatars\/[a-f0-9]{32}$/.test(a?.avatarUrl||'')){const img=document.createElement('img');img.src=a.avatarUrl;img.alt='';box.append(img);}else box.textContent=(a?.name||'?').slice(0,1);return box;};
  function popup(title,body,trigger){
    const dialog=el('dialog','','comment-dialog'),head=el('div','','comment-dialog-head'),close=el('button','×','comment-dialog-close');
    close.type='button';close.setAttribute('aria-label','Stäng');const heading=el('h2',title);heading.id='comment-dialog-title';dialog.setAttribute('aria-labelledby',heading.id);head.append(heading,close);dialog.append(head,body);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();trigger?.focus();},{once:true});dialog.showModal();return dialog;
  }
  function login(trigger){const body=el('div','','comment-login');body.append(el('strong','Vill du kommentera?'),el('p','Du måste vara inloggad för att skriva en kommentar.'));const a=el('a','Logga in','btn btn-wine');a.href='/login';body.append(a);popup('Logga in',body,trigger);}
  function report(type,id,trigger){
    const form=el('form','','comment-report-form'),label=el('label','Varför rapporterar du kommentaren?'),field=el('textarea'),button=el('button','Skicka rapport','btn btn-wine'),status=el('p','','reply-message');
    field.id='comment-report-reason';label.htmlFor=field.id;field.required=true;field.minLength=5;field.maxLength=500;field.rows=4;field.placeholder='Beskriv kort vad som är olämpligt…';button.type='submit';status.setAttribute('role','status');form.append(label,field,el('small','Rapporten är privat och kan läsas av behöriga moderatorer. Undvik känsliga personuppgifter.'),button,status);const d=popup('Rapportera kommentar',form,trigger);
    form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{await accountApi.request('/api/comment-reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,commentId:id,reason:field.value})});form.replaceChildren(el('p','Tack! Din rapport har skickats för granskning.'));}catch(error){if(error.status===401){d.close();login(trigger);}else status.textContent=error.message;}finally{button.disabled=false;}};
  }
  function menu(c,type,remove,account){
    const root=el('details','','comment-options'),trigger=el('summary','⋯','comment-options-trigger'),items=el('div','','comment-options-menu'),button=el('button',c.own?'Radera kommentar':'Rapportera kommentar',c.own?'comment-option danger':'comment-option');trigger.setAttribute('aria-label','Kommentaralternativ');button.type='button';items.append(button);root.append(trigger,items);
    button.onclick=()=>{root.open=false;if(c.own)remove();else if(!account)login(trigger);else report(type,c.id,trigger);};return root;
  }
  window.commentActions={login,menu};
  window.initArticleComments=function(slug,account){
    const section=$('comments-section'),list=$('comments-list'),compose=$('comments-compose'),more=$('comments-more'),status=$('comments-status');
    if(!section)return;section.hidden=false;
    const url='/api/posts/'+encodeURIComponent(slug)+'/comments';let page=0,busy=false;
    const say=message=>{status.textContent=message;};
    function render(c){const row=el('article','','comment-card'),head=el('div','','comment-head'),who=el('div','','comment-who');
      who.append(el('strong',c.author.name),el('small',[c.author.schoolClass,new Date(c.createdAt).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'})].filter(Boolean).join(' · ')));
      head.append(avatar(c.author),who);
      if(c.own||!c.hidden)head.append(menu(c,'news',async()=>{if(!confirm('Radera din kommentar permanent?'))return;try{await accountApi.request('/api/comments/'+encodeURIComponent(c.id),{method:'DELETE'});await load(true);say('Din kommentar har raderats.');}catch(error){say(error.message);}},!!account?.id));
      row.append(head,el('p',c.body,'comment-body'));if(c.hidden)row.append(el('small','Dold av moderator · Bara du och behöriga moderatorer kan se den.','comment-hidden'));else {const reactions=el('div','','comment-reactions');reactions.dataset.reactionType='comment';reactions.dataset.reactionId=c.id;const heart=el('div','','comment-heart-widget');heart.dataset.reactionType='comment';heart.dataset.reactionId=c.id;heart.dataset.reactionHeart='true';row.append(heart,reactions);}return row;
    }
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
