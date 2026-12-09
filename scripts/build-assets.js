// Build the public-only asset directory used by Cloudflare Workers Static Assets.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const file of fs.readdirSync(root)) {
  if (file.endsWith('.html') || ['robots.txt', '_headers', '_redirects'].includes(file)) {
    fs.copyFileSync(path.join(root, file), path.join(dist, file));
  }
}

for (const directory of ['css', 'js', 'images', 'admin']) {
  fs.cpSync(path.join(root, directory), path.join(dist, directory), { recursive: true });
}

for(const asset of ['profil.html','login.html','js/account-api.js','js/profile.js','js/login.js','js/comments.js','nyhet.html','galleri.html','js/gallery.js','confessions.html','js/confessions.js','js/reactions.js']) {
  if(!fs.existsSync(path.join(dist,asset)))throw new Error('Missing account asset: '+asset);
}
// A direct widget tag bypasses cookie consent even if the JS loader is guarded.
for (const file of fs.readdirSync(root).filter(file=>file.endsWith('.html')).concat('admin/index.html')) {
  if (/talksilo\.com\/widget\.js/i.test(fs.readFileSync(path.join(dist,file),'utf8'))) throw new Error('Unconditional TalkSilo widget in '+file);
}
console.log('✔ dist/ built for Cloudflare Workers Static Assets');
