(function(){
'use strict';
const key='site_theme',media=matchMedia('(prefers-color-scheme: dark)'),allowed=['light','dark','system'];
let choice='system';
try{const saved=localStorage.getItem(key);if(allowed.includes(saved))choice=saved;}catch{}
function apply(){const resolved=choice==='system'?(media.matches?'dark':'light'):choice;document.documentElement.dataset.theme=resolved;document.documentElement.dataset.themeChoice=choice;document.querySelectorAll('[data-theme-select]').forEach(el=>{el.value=choice;});}
function set(value){if(!allowed.includes(value))return;choice=value;try{localStorage.setItem(key,value);}catch{}apply();}
function markup(){return '<label class="theme-control"><span>Utseende</span><select data-theme-select aria-label="Webbplatsens utseende"><option value="system">System</option><option value="light">Ljust</option><option value="dark">Mörkt</option></select></label>';}
document.addEventListener('change',e=>{if(e.target.matches('[data-theme-select]'))set(e.target.value);});
document.addEventListener('DOMContentLoaded',apply);media.addEventListener('change',apply);
addEventListener('storage',e=>{if(e.key===key||e.key===null){choice=allowed.includes(e.newValue)?e.newValue:'system';apply();}});
window.siteTheme={apply,set,markup};apply();
})();
