'use strict';
const pages = new Set(['index','profil','login','om-oss','styrelsen','nyheter','galleri','confessions','nyhet','bli-medlem','kontakt','integritet','villkor','404']);
function siteAssetPath(path) {
  if(path==='/')return '/index.html';
  if(path==='/admin'||path==='/admin/')return '/admin/index.html';
  if(/^\/nyheter\/[^/]+\/?$/.test(path))return '/nyhet.html';
  const page=path.replace(/^\//,'').replace(/\/$/,'');
  if(pages.has(page))return '/'+page+'.html';
  return path;
}
module.exports=siteAssetPath;
