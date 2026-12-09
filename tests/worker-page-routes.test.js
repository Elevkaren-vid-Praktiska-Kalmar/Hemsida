const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('../utils/site-asset-path');
const fs=require('node:fs');
test('profile, login, admin and all public pages resolve to their exact HTML files',()=>{
  const pairs=[['/','/index.html'],['/profil','/profil.html'],['/profil/','/profil.html'],['/profil.html','/profil.html'],['/login','/login.html'],['/login.html','/login.html'],['/admin/','/admin/index.html'],['/admin','/admin/index.html'],['/nyheter/example','/nyhet.html'],['/nyheter','/nyheter.html'],['/galleri','/galleri.html'],['/galleri/','/galleri.html'],['/confessions','/confessions.html'],['/confessions/','/confessions.html'],['/styrelsen','/styrelsen.html'],['/om-oss','/om-oss.html'],['/bli-medlem','/bli-medlem.html'],['/kontakt','/kontakt.html'],['/integritet','/integritet.html'],['/villkor','/villkor.html']];
  for(const [url,file] of pairs){assert.equal(path(url),file,url);assert.ok(fs.existsSync(require('node:path').join(__dirname,'..',file)),file);}
  for(const asset of ['/api/auth/me','/js/profile.js','/unknown','/images/logo.png'])assert.equal(path(asset),asset);
});
