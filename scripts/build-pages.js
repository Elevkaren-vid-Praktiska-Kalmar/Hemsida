// Bygger mappen "dist" med enbart publika filer så att server.js, miljövariabler m.m. aldrig publiceras.
const fs = require('fs');
const path = require('path');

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
console.log('✔ dist/ byggd för Cloudflare Pages');
