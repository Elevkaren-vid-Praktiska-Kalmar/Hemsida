(function(root){
  'use strict';
  async function readAccountResponse(response) {
    const raw=(await response.text()).replace(/^\uFEFF/,'').trim();
    let data;
    try { data=JSON.parse(raw); } catch {
      throw new Error('Servern kunde inte svara korrekt (HTTP '+response.status+'). Försök igen.');
    }
    if(!response.ok) {
      const error=new Error(typeof data?.error==='string'?data.error:'Något gick fel (HTTP '+response.status+').');
      error.status=response.status;throw error;
    }
    if(!data || typeof data!=='object')throw new Error('Servern skickade ett ogiltigt svar.');
    return data;
  }
  async function request(url,options={}) {
    let response;
    try { response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,headers:{Accept:'application/json',...(options.headers||{})}}); }
    catch { throw new Error('Kunde inte nå servern. Kontrollera anslutningen och försök igen.'); }
    return readAccountResponse(response);
  }
  root.accountApi={request,readAccountResponse};
  if(typeof module!=='undefined')module.exports=root.accountApi;
})(typeof window==='undefined'?globalThis:window);
