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
console.log('✔ dist/ built for Cloudflare Workers Static Assets');
