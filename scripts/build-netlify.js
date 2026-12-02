// Bygger mappen "dist" med enbart publika filer (så att .env, server.js m.m. aldrig publiceras)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const f of fs.readdirSync(root)) {
  if (f.endsWith('.html') || f === 'robots.txt') fs.copyFileSync(path.join(root, f), path.join(dist, f));
}
for (const d of ['css', 'js', 'images', 'admin']) fs.cpSync(path.join(root, d), path.join(dist, d), { recursive: true });
console.log('✔ dist/ byggd');
