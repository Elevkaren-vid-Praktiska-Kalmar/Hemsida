(function(){
'use strict';
const key='site_theme',media=matchMedia('(prefers-color-scheme: dark)'),allowed=['light','dark','system'];
let choice='system';
try{const saved=localStorage.getItem(key);if(allowed.includes(saved))choice=saved;}catch{}
const icons={system:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',dark:'<path d="M20.8 14.2A9 9 0 0 1 9.8 3.2 9 9 0 1 0 20.8 14.2Z"/>',light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'};
const labels={system:'System (standard)',dark:'Mörkt läge',light:'Ljust läge'};
function markup(){return '<div class="theme-switch" role="group" aria-label="Välj utseende">'+['system','dark','light'].map(v=>'<button type="button" class="theme-option" data-theme-value="'+v+'" aria-label="'+labels[v]+'" title="'+labels[v]+'" aria-pressed="'+(choice===v)+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[v]+'</svg></button>').join('')+'</div>';}
function apply(){const resolved=choice==='system'?(media.matches?'dark':'light'):choice;document.documentElement.dataset.theme=resolved;document.documentElement.dataset.themeChoice=choice;document.querySelectorAll('[data-theme-mount]').forEach(el=>{if(!el.firstElementChild)el.innerHTML=markup();});document.querySelectorAll('[data-theme-value]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.themeValue===choice)));}
function set(value){if(!allowed.includes(value))return;choice=value;try{localStorage.setItem(key,value);}catch{}apply();}
document.addEventListener('click',e=>{const b=e.target.closest('[data-theme-value]');if(b)set(b.dataset.themeValue);});
document.addEventListener('DOMContentLoaded',apply);media.addEventListener('change',apply);
addEventListener('storage',e=>{if(e.key===key||e.key===null){choice=allowed.includes(e.newValue)?e.newValue:'system';apply();}});
window.siteTheme={apply,set,markup};apply();
})();
