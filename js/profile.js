(() => {
  'use strict';
  const $=id=>document.getElementById(id); let me,stats;
  const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
  async function api(path,method='GET',body){const opts={method,credentials:'same-origin',cache:'no-store',headers:{}};if(body!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}try{return await accountApi.request('/api/auth/'+path,opts);}catch(error){if(error.status===401){location.replace('/login.html');throw Error('Logga in igen.');}throw error;}}
  function status(s,bad=false){const e=$('profile-status');e.textContent=s;e.className=bad?'bad':'';e.hidden=false;}
  function bind(el,event,work){el.addEventListener(event,async e=>{e.preventDefault();const button=el.tagName==='FORM'?el.querySelector('[type=submit]'):el;button.disabled=true;try{await work(e);}catch(ex){status(ex.message,true);}finally{button.disabled=el.id==='avatar-remove'&&!validAvatar(me?.avatarUrl);}});}
  const validAvatar=url=>/^\/api\/avatars\/[0-9a-f]{32}$/.test(url||'');
  function paintAvatar(el){el.replaceChildren();if(validAvatar(me.avatarUrl)){const img=document.createElement('img');img.src=me.avatarUrl;img.alt='';el.append(img);}else el.textContent=(me.firstName||me.name||'?').slice(0,1)+(me.lastName||'').slice(0,1);}
  async function prepareImage(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error('Välj en JPG, PNG eller WEBP på högst 10 MB.');
    const url=URL.createObjectURL(file);
    try{const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>30000000)throw Error('Bilden är för stor.');
      const canvas=document.createElement('canvas');canvas.width=canvas.height=384;const ctx=canvas.getContext('2d');const size=Math.min(img.naturalWidth,img.naturalHeight);ctx.fillStyle='#f0eee8';ctx.fillRect(0,0,384,384);ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,384,384);
      return canvas.toDataURL('image/jpeg',.84);
    }finally{URL.revokeObjectURL(url);}
  }
  function profile(){const summary=me.accountStatusSummary||{},dot=$('account-status-dot');dot.hidden=!me.commentRestriction&&!summary.warningCount&&!summary.pendingAppeals;dot.textContent=String(summary.pendingAppeals||summary.warningCount||'!');const f=$('profile-form');$('profile-name').textContent=me.name;$('profile-email').textContent=me.email;const a=$('profile-avatar');paintAvatar(a);paintAvatar($('avatar-preview'));$('avatar-remove').disabled=!validAvatar(me.avatarUrl);document.querySelectorAll('a.profile-avatar').forEach(paintAvatar);const slot=$('admin-link-slot');slot.replaceChildren();if(me.isAdmin===true){const link=text('a','Adminpanel ↗','btn btn-light');link.href='/admin/';slot.append(link);}for(const k of ['firstName','lastName','phone','schoolClass'])f.elements[k].value=me[k]||'';}
  async function loadStats(){stats=await api('analytics');$('analytics-optin').checked=stats.enabled;const metrics=$('stats-summary');metrics.replaceChildren();for(const [k,l] of [['pageViews','Sidvisningar'],['clicks','Klick'],['seconds','Aktiv tid (sek)']]){const card=text('div','','profile-metric');card.append(text('strong',stats.rows.reduce((sum,row)=>sum+Number(row[k]||0),0).toLocaleString('sv-SE')),text('span',l));metrics.append(card);}const rows=$('stats-rows');rows.replaceChildren();for(const row of stats.rows){const tr=document.createElement('tr');for(const k of ['day','pageViews','clicks','seconds'])tr.append(text('td',String(row[k]??0)));rows.append(tr);}if(!stats.rows.length){const tr=document.createElement('tr'),td=text('td','Ingen statistik sparad.');td.colSpan=4;tr.append(td);rows.append(tr);}}
  async function loadSessions(){const data=await api('sessions'),list=$('session-list');list.replaceChildren();for(const s of data){const row=text('div','','profile-session');const details=text('div','');details.append(text('strong',s.device+(s.current?' · Den här enheten':'')),text('small','Inloggad '+new Date(s.createdAt).toLocaleString('sv-SE')));const button=text('button','Logga ut','btn btn-outline-dark');button.type='button';bind(button,'click',async()=>{if(!confirm('Logga ut den här enheten?'))return;const r=await api('sessions/'+encodeURIComponent(s.id),'DELETE');if(r.current)location.replace('/login.html');else await loadSessions();});row.append(details,button);list.append(row);}}
  async function loadComments(){
    const [news,replies]=await Promise.all([api('comments'),api('confession-comments')]);const comments=[...news,...replies].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)),list=$('own-comments');list.replaceChildren();
    for(const c of comments){const row=text('article','','own-comment'),header=text('div','','own-comment-head');
      const title=c.slug||c.confessionId?text('a',c.article):text('strong',c.article);if(c.slug)title.href='/nyheter/'+encodeURIComponent(c.slug);if(c.confessionId)title.href='/confessions';
      const del=text('button','Radera','btn profile-danger');del.type='button';bind(del,'click',async()=>{if(!confirm('Radera din kommentar permanent?'))return;await accountApi.request(c.confessionId?'/api/confessions/'+encodeURIComponent(c.confessionId)+'/comments/'+encodeURIComponent(c.id):'/api/comments/'+encodeURIComponent(c.id),{method:'DELETE'});await loadComments();status('Kommentaren har raderats.');});
      header.append(title,del);row.append(header,text('small',new Date(c.createdAt).toLocaleString('sv-SE')+(c.hidden?' · Dold av moderator':'')),text('p',c.body));list.append(row);
    }
    if(!comments.length)list.append(text('p','Du har inte skrivit några kommentarer ännu.','muted'));
  }
  const decisionLabels={warning:'Kontovarning',mute:'Skrivspärr',ban:'Kontoavstängning',removal:'Kommentar borttagen'};
  const appealLabels={pending:'Under granskning',accepted:'Godkänd',denied:'Nekad'};
  const fmt=value=>value?new Date(value).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'}):'';
  async function loadAccountStatus(){
    const host=$('account-status-body'),d=await api('account-status'),s=d.state||{},r=d.restriction;
    host.replaceChildren();const summary=text('div','','account-status-summary '+(r?.type==='ban'?'status-banned':r?'status-muted':s.warningCount?'status-warning':'status-clear'));
    const main=text('div','','account-status-main'),heading=text('h3',r?.type==='ban'?'Ditt konto är avstängt':r?'Aktiv skrivspärr':s.warningCount?'Ditt konto har varningar':'Ditt konto är i gott skick');
    main.append(heading,text('p',r?.type==='ban'?'Du kan fortfarande läsa besluten, överklaga och hantera din säkerhet. Du kan inte kommentera.':r?(r.until?'Du kan kommentera igen efter '+fmt(r.until)+'.':'Du kan inte kommentera förrän en administratör häver spärren.'):'Du har ingen aktiv skrivspärr eller avstängning.'));
    const steps=text('div','','warning-meter');for(let i=0;i<3;i++){const block=text('span','','warning-meter-step'+(i<(s.warningCount||0)?' filled':''));steps.append(block);}
    main.append(text('strong',(s.warningCount||0)+' aktiva varningar','warning-count'),steps,text('small','Tre aktiva varningar leder till automatisk kontoavstängning.','muted'));
    summary.append(main);host.append(summary);
    const dot=$('account-status-dot');dot.hidden=!r&&!s.warningCount&&!s.pendingAppeals;dot.textContent=String(s.pendingAppeals||s.warningCount||'!');
    if(s.pendingAppeals)host.append(text('p',s.pendingAppeals+' överklagan'+(s.pendingAppeals===1?'':'r')+' väntar på granskning.','status-pending-note'));
    const list=text('div','','account-decision-list');host.append(text('h3','Beslut och överklaganden','account-status-heading'),list);
    if(!d.items.length){list.append(text('p','Inga beslut har registrerats på ditt konto.','muted'));return;}
    for(const c of d.items){
      const card=text('article','','account-decision'),top=text('div','','account-decision-top'),title=text('strong',decisionLabels[c.type]||'Beslut'),badge=text('span',c.revokedAt?'Återkallad':c.active?'Aktiv':'Avslutad','decision-badge '+(c.revokedAt?'good':c.active?'active':''));
      top.append(title,badge);card.append(top,text('small',fmt(c.createdAt)+(c.until?' · Gäller till '+fmt(c.until):c.type==='mute'||c.type==='ban'?' · Tills vidare':''),'muted'),text('p',c.reason,'decision-reason'));
      if(c.commentBody){const evidence=text('details','','decision-evidence');evidence.append(text('summary','Kommentaren som beslutet gäller'),text('p',c.commentBody));card.append(evidence);}
      if(c.revokedAt)card.append(text('p','Återkallad '+fmt(c.revokedAt)+': '+c.revocationReason,'decision-result'));
      if(c.appeal){const box=text('div','','decision-appeal');box.append(text('strong','Överklagan · '+appealLabels[c.appeal.status]),text('small',fmt(c.appeal.submittedAt),'muted'),text('p',c.appeal.body));if(c.appeal.decidedAt)box.append(text('small','Beslut '+fmt(c.appeal.decidedAt),'muted'),text('p',c.appeal.decisionReason,'decision-result'));card.append(box);}
      else if(!c.revokedAt){const details=text('details','','decision-appeal-form'),form=text('form',''),label=text('label','Varför bör beslutet ändras?'),field=document.createElement('textarea'),button=text('button','Skicka överklagan','btn btn-wine'),counter=text('small','0 / 1500','muted');field.id='appeal-'+c.id;label.htmlFor=field.id;field.required=true;field.minLength=5;field.maxLength=1500;field.rows=4;field.placeholder='Beskriv vad du anser är fel med beslutet…';field.oninput=()=>counter.textContent=field.value.length+' / 1500';button.type='submit';form.append(label,field,counter,text('small','Överklagan är privat och granskas av behöriga administratörer. Spärren gäller medan den granskas.','muted'),button);details.append(text('summary','Överklaga beslut'),form);card.append(details);bind(form,'submit',async()=>{if(!form.reportValidity())return;await api('account-status/appeals/'+c.id,'POST',{body:field.value});await loadAccountStatus();status('Din överklagan har skickats.');});}
      list.append(card);
    }
  }
  const tabs=[...document.querySelectorAll('.profile-nav a')],panels=[...document.querySelectorAll('.profile-grid > section')];
  let tabVersion=0;
  async function selectTab(){
    const target=location.hash.slice(1),selected=panels.some(p=>p.id===target)?target:me?.commentRestriction?'kontostatus':'personligt',version=++tabVersion;
    for(const p of panels)p.hidden=p.id!==selected;for(const a of tabs){const on=a.getAttribute('href')==='#'+selected;a.classList.toggle('active',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    try{if(selected==='sakerhet')await loadFactor();if(selected==='kontostatus')await loadAccountStatus();if(selected==='statistik')await loadStats();if(selected==='enheter')await loadSessions();if(selected==='mina-kommentarer')await loadComments();}
    catch(error){if(version===tabVersion)status(error.message,true);}
  }
  function download(obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='mina-kontouppgifter.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  bind($('avatar-file'),'change',async e=>{const file=e.target.files[0];if(!file)return;try{const image=await prepareImage(file);me=await api('avatar','PUT',{image});profile();status('Din profilbild har sparats.');}finally{e.target.value='';}});
  bind($('avatar-remove'),'click',async()=>{if(!confirm('Ta bort din profilbild?'))return;me=await api('avatar','DELETE',{});profile();status('Profilbilden togs bort.');});
  bind($('profile-form'),'submit',async()=>{me=await api('profile','PUT',Object.fromEntries(new FormData($('profile-form'))));profile();status('Dina uppgifter har sparats.');});
  bind($('analytics-optin'),'change',async e=>{try{await api('analytics','PUT',{enabled:e.target.checked});await loadStats();status('Ditt statistikval har sparats.');}catch(ex){e.target.checked=stats?.enabled===true;throw ex;}});
  bind($('stats-export'),'click',async()=>{const fresh=await api('analytics');const user=await api('me');const sessions=await api('sessions');const comments=await api('comments'),confessionComments=await api('confession-comments');const accountStatus=await api('account-status');download({profile:user,analytics:fresh,comments,confessionComments,accountStatus,sessions:sessions.map(({device,createdAt,expiresAt})=>({device,createdAt,expiresAt}))});status('Dina kontouppgifter har hämtats.');});
  bind($('stats-delete'),'click',async()=>{if(!confirm('Din frivilliga statistik hjälper oss förbättra webbplatsen. Om du raderar den syns den inte längre för dig eller administratörerna. Insamlingen för ditt konto stängs av. Tidigare exporterade kopior och eventuell anonym dagsstatistik kan inte återkallas automatiskt. Vill du fortsätta?'))return;if(prompt('Det går inte att ångra. Skriv RADERA MIN STATISTIK för att bekräfta:')!=='RADERA MIN STATISTIK')return;await api('analytics','DELETE',{confirmation:'RADERA MIN STATISTIK'});await loadStats();status('Din kontostatistik är raderad och insamlingen avstängd.');});
  let recoveryCodes=[];
  function clearFactorSetup(){$('factor-setup').hidden=true;$('factor-qr').removeAttribute('src');$('factor-key').value='';$('factor-apple').removeAttribute('href');$('factor-enable').reset();}
  async function loadFactor(){const d=await api('2fa');$('factor-state').textContent=d.enabled?'Aktiverad · '+d.recoveryRemaining+' reservkoder kvar':'Inte aktiverad';$('factor-start').hidden=d.enabled||!$('factor-setup').hidden;$('factor-disable').hidden=!d.enabled||!$('factor-recovery').hidden;$('pw-factor-field').hidden=!d.enabled;$('pw-factor').required=d.enabled;}
  bind($('factor-start'),'submit',async()=>{const form=$('factor-start'),d=await api('2fa/setup','POST',Object.fromEntries(new FormData(form)));form.reset();form.hidden=true;$('factor-qr').src=d.qr;$('factor-key').value=d.secret;if(typeof d.uri==='string'&&d.uri.startsWith('otpauth://totp/'))$('factor-apple').href='apple-'+d.uri;$('factor-setup').hidden=false;});
  bind($('factor-copy'),'click',async()=>{await navigator.clipboard.writeText($('factor-key').value);status('Installationsnyckeln kopierades.');});
  bind($('factor-cancel'),'click',async()=>{clearFactorSetup();await loadFactor();});
  bind($('factor-enable'),'submit',async()=>{const d=await api('2fa/enable','POST',Object.fromEntries(new FormData($('factor-enable'))));recoveryCodes=d.recoveryCodes||[];clearFactorSetup();$('factor-codes').textContent=recoveryCodes.join('\n');$('factor-recovery').hidden=false;me=d.user;await loadFactor();status('Tvåstegsverifiering är aktiverad. Spara dina reservkoder.');});
  bind($('factor-download'),'click',async()=>{const url=URL.createObjectURL(new Blob(['Elevkåren – privata reservkoder\n'+recoveryCodes.join('\n')],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download='elevkaren-reservkoder.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  bind($('factor-done'),'click',async()=>{recoveryCodes=[];$('factor-codes').textContent='';$('factor-recovery').hidden=true;await loadFactor();});
  bind($('factor-disable'),'submit',async()=>{if(!confirm('Vill du stänga av tvåstegsverifiering?'))return;const form=$('factor-disable'),d=await api('2fa/disable','POST',Object.fromEntries(new FormData(form)));form.reset();me=d.user;await loadFactor();status('Tvåstegsverifiering är avstängd.');});
  bind($('password-form'),'submit',async()=>{await api('password','PUT',Object.fromEntries(new FormData($('password-form'))));location.replace('/login.html');});
  bind($('logout'),'click',async()=>{await api('logout','POST');location.replace('/login.html');});
  bind($('logout-all'),'click',async()=>{if(!confirm('Logga ut från alla enheter, inklusive den här?'))return;await api('sessions/all','DELETE');location.replace('/login.html');});
  (async()=>{try{me=await api('me');profile();$('profile-loading').hidden=true;$('profile-content').hidden=false;window.addEventListener('hashchange',selectTab);await selectTab();}catch(ex){status(ex.message,true);$('profile-loading').textContent='Kunde inte ladda profilen: '+ex.message;}})();
})();
