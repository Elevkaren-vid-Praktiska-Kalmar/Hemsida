(() => {
  const $=id=>document.getElementById(id), login=$('login-form'), register=$('register-form');
  const err=$('err'), re=$('register-error'),otp=$('two-factor-login'),otpError=$('otp-error');let challenge=null;
  function error(box,text){box.textContent=text;box.hidden=!text;}
  async function send(path,data){return accountApi.request('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});}
  const redirect=()=>location.replace('/profil');
  async function verifySession(){try{return await accountApi.request('/api/auth/me');}catch(error){if(error.status===401)throw Error('Inloggningen accepterades, men webbläsaren kunde inte behålla sessionskakan. Tillåt nödvändiga kakor och försök igen.');throw error;}}
  accountApi.request('/api/auth/me').then(user=>{if(user?.id)redirect();}).catch(()=>{});
  function step(two){
    $('register-step-one').hidden=two;$('register-step-two').hidden=!two;
    $('register-progress').textContent=two?'Steg 2 av 2 · Säkerhet':'Steg 1 av 2 · Dina uppgifter';
    $('register-bar').classList.toggle('complete',two);
    error(re,'');
  }
  function mode(on){challenge=null;otp.hidden=true;otp.reset();error(otpError,'');$('login-otp').inputMode='numeric';$('login-otp').placeholder='000000';$('use-recovery').textContent='Använd en reservkod';login.hidden=on;register.hidden=!on;$('login-switch').hidden=on;document.querySelector('.login-card h1').textContent=on?'Skapa konto':'Logga in';document.querySelector('.login-card .sub').textContent=on?'Välkommen till elevkårens digitala gemenskap.':'Logga in för att hantera din profil och dina inställningar.';error(re,'');error(err,'');if(on){step(false);$('firstName').focus();}else $('email').focus();}
  $('show-register').onclick=()=>mode(true);$('show-login').onclick=()=>mode(false);
  $('register-next').onclick=()=>{for(const el of $('register-step-one').querySelectorAll('input'))if(!el.reportValidity())return;step(true);$('reg-password').focus();};
  $('register-back').onclick=()=>step(false);
  $('toggle-pw').onclick=e=>{const el=$('password');el.type=el.type==='password'?'text':'password';e.currentTarget.textContent=el.type==='password'?'Visa':'Dölj';};
  login.onsubmit=async e=>{e.preventDefault();const button=login.querySelector('[type=submit]');button.disabled=true;error(err,'');try{const result=await send('login',{email:$('email').value,password:$('password').value});if(result.twoFactorRequired&&typeof result.challenge==='string'){challenge=result.challenge;$('password').value='';login.hidden=true;$('login-switch').hidden=true;otp.hidden=false;document.querySelector('.login-card h1').textContent='Tvåstegsverifiering';document.querySelector('.login-card .sub').textContent='Ett extra skydd för ditt konto.';$('login-otp').focus();return;}if(!result.ok)throw Error('Inloggningen kunde inte slutföras.');await verifySession();redirect();}catch(ex){error(err,ex.message);}finally{button.disabled=false;}};
  $('otp-back').onclick=()=>mode(false);
  $('use-recovery').onclick=()=>{const el=$('login-otp'),recovery=el.inputMode!=='text';el.inputMode=recovery?'text':'numeric';el.placeholder=recovery?'XXXXX-XXXXX-XXXXX-XXXXX':'000000';el.value='';$('use-recovery').textContent=recovery?'Använd en verifieringskod':'Använd en reservkod';el.focus();};
  otp.onsubmit=async e=>{e.preventDefault();const button=otp.querySelector('[type=submit]');button.disabled=true;error(otpError,'');try{const result=await send('login/2fa',{challenge,code:$('login-otp').value.trim()});if(!result.ok)throw Error('Inloggningen kunde inte slutföras.');challenge=null;await verifySession();redirect();}catch(ex){error(otpError,ex.message);if(ex.status===401)challenge=null;}finally{button.disabled=false;}};
  register.onsubmit=async e=>{e.preventDefault();if(!$('register-step-one').hidden){$('register-next').click();return;}const button=register.querySelector('[type=submit]');const d=Object.fromEntries(new FormData(register));if(d.password!==d.confirm)return error(re,'Lösenorden matchar inte.');if(new TextEncoder().encode(d.password).length>72)return error(re,'Lösenordet är för långt.');d.acceptTerms=register.elements.acceptTerms.checked;delete d.confirm;button.disabled=true;error(re,'');try{const result=await send('register',d);if(!result.ok)throw Error('Något gick fel.');await verifySession();redirect();}catch(ex){error(re,ex.message);}finally{button.disabled=false;}};
})();
