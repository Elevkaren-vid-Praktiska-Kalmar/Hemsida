(() => {
  'use strict';
  const $=id=>document.getElementById(id); let me,stats;
  const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
  async function api(path,method='GET',body){const opts={method,credentials:'same-origin',cache:'no-store',headers:{}};if(body!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}try{return await accountApi.request('/api/auth/'+path,opts);}catch(error){if(error.status===401){location.replace('/login.html');throw Error('Logga in igen.');}throw error;}}
  function status(s,bad=false){const e=$('profile-status');e.textContent=s;e.className=bad?'bad':'';e.hidden=false;}
  function bind(el,event,work){el.addEventListener(event,async e=>{e.preventDefault();const button=el.tagName==='FORM'?el.querySelector('[type=submit]'):el;button.disabled=true;try{await work(e);}catch(ex){status(ex.message,true);}finally{button.disabled=false;}});}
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
  function profile(){const f=$('profile-form');$('profile-name').textContent=me.name;$('profile-email').textContent=me.email;const a=$('profile-avatar');paintAvatar(a);paintAvatar($('avatar-preview'));$('avatar-remove').disabled=!validAvatar(me.avatarUrl);document.querySelectorAll('a.profile-avatar').forEach(paintAvatar);const slot=$('admin-link-slot');slot.replaceChildren();if(me.isAdmin===true){const link=text('a','Adminpanel ↗','btn btn-light');link.href='/admin/';slot.append(link);}for(const k of ['firstName','lastName','phone','schoolClass'])f.elements[k].value=me[k]||'';}
  async function loadStats(){stats=await api('analytics');$('analytics-optin').checked=stats.enabled;const metrics=$('stats-summary');metrics.replaceChildren();for(const [k,l] of [['pageViews','Sidvisningar'],['clicks','Klick'],['seconds','Aktiv tid (sek)']]){const card=text('div','','profile-metric');card.append(text('strong',stats.rows.reduce((sum,row)=>sum+Number(row[k]||0),0).toLocaleString('sv-SE')),text('span',l));metrics.append(card);}const rows=$('stats-rows');rows.replaceChildren();for(const row of stats.rows){const tr=document.createElement('tr');for(const k of ['day','pageViews','clicks','seconds'])tr.append(text('td',String(row[k]??0)));rows.append(tr);}if(!stats.rows.length){const tr=document.createElement('tr'),td=text('td','Ingen statistik sparad.');td.colSpan=4;tr.append(td);rows.append(tr);}}
  async function loadSessions(){const data=await api('sessions'),list=$('session-list');list.replaceChildren();for(const s of data){const row=text('div','','profile-session');const details=text('div','');details.append(text('strong',s.device+(s.current?' · Den här enheten':'')),text('small','Inloggad '+new Date(s.createdAt).toLocaleString('sv-SE')));const button=text('button','Logga ut','btn btn-outline-dark');button.type='button';bind(button,'click',async()=>{if(!confirm('Logga ut den här enheten?'))return;const r=await api('sessions/'+encodeURIComponent(s.id),'DELETE');if(r.current)location.replace('/login.html');else await loadSessions();});row.append(details,button);list.append(row);}}
  async function loadComments(){
    const comments=await api('comments'),list=$('own-comments');list.replaceChildren();
    for(const c of comments){const row=text('article','','own-comment'),header=text('div','','own-comment-head');
      const title=c.slug?text('a',c.article):text('strong',c.article);if(c.slug)title.href='/nyheter/'+encodeURIComponent(c.slug);
      const del=text('button','Radera','btn profile-danger');del.type='button';bind(del,'click',async()=>{if(!confirm('Radera din kommentar permanent?'))return;await accountApi.request('/api/comments/'+encodeURIComponent(c.id),{method:'DELETE'});await loadComments();status('Kommentaren har raderats.');});
      header.append(title,del);row.append(header,text('small',new Date(c.createdAt).toLocaleString('sv-SE')+(c.hidden?' · Dold av moderator':'')),text('p',c.body));list.append(row);
    }
    if(!comments.length)list.append(text('p','Du har inte skrivit några kommentarer ännu.','muted'));
  }
  function download(obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='mina-kontouppgifter.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  bind($('avatar-file'),'change',async e=>{const file=e.target.files[0];if(!file)return;try{const image=await prepareImage(file);me=await api('avatar','PUT',{image});profile();status('Din profilbild har sparats.');}finally{e.target.value='';}});
  bind($('avatar-remove'),'click',async()=>{if(!confirm('Ta bort din profilbild?'))return;me=await api('avatar','DELETE',{});profile();status('Profilbilden togs bort.');});
  bind($('profile-form'),'submit',async()=>{me=await api('profile','PUT',Object.fromEntries(new FormData($('profile-form'))));profile();status('Dina uppgifter har sparats.');});
  bind($('analytics-optin'),'change',async e=>{try{await api('analytics','PUT',{enabled:e.target.checked});await loadStats();status('Ditt statistikval har sparats.');}catch(ex){e.target.checked=stats?.enabled===true;throw ex;}});
  bind($('stats-export'),'click',async()=>{const fresh=await api('analytics');const user=await api('me');const sessions=await api('sessions');const comments=await api('comments');download({profile:user,analytics:fresh,comments,sessions:sessions.map(({device,createdAt,expiresAt})=>({device,createdAt,expiresAt}))});status('Dina kontouppgifter har hämtats.');});
  bind($('stats-delete'),'click',async()=>{if(!confirm('Din frivilliga statistik hjälper oss förbättra webbplatsen. Om du raderar den syns den inte längre för dig eller administratörerna. Insamlingen för ditt konto stängs av. Tidigare exporterade kopior och eventuell anonym dagsstatistik kan inte återkallas automatiskt. Vill du fortsätta?'))return;if(prompt('Det går inte att ångra. Skriv RADERA MIN STATISTIK för att bekräfta:')!=='RADERA MIN STATISTIK')return;await api('analytics','DELETE',{confirmation:'RADERA MIN STATISTIK'});await loadStats();status('Din kontostatistik är raderad och insamlingen avstängd.');});
  bind($('password-form'),'submit',async()=>{await api('password','PUT',Object.fromEntries(new FormData($('password-form'))));location.replace('/login.html');});
  bind($('logout'),'click',async()=>{await api('logout','POST');location.replace('/login.html');});
  bind($('logout-all'),'click',async()=>{if(!confirm('Logga ut från alla enheter, inklusive den här?'))return;await api('sessions/all','DELETE');location.replace('/login.html');});
  (async()=>{try{me=await api('me');profile();$('profile-loading').hidden=true;$('profile-content').hidden=false;const results=await Promise.allSettled([loadStats(),loadSessions(),loadComments()]);if(results.some(r=>r.status==='rejected'))status('Vissa uppgifter kunde inte hämtas. Ladda om sidan för att försöka igen.',true);}catch(ex){status(ex.message,true);$('profile-loading').textContent='Kunde inte ladda profilen: '+ex.message;}})();
})();
