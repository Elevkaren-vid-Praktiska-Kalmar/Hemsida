// Startar webbplatsen på din egen dator/server:  npm start
require('dotenv').config();
const create = require('./app');

const app = create({ withSite: true });
const PORT = process.env.PORT || 3000;

app
  .ensureReady()
  .then(() => app.listen(PORT, () => console.log(`✔ Servern körs på http://localhost:${PORT}`)))
  .catch((e) => {
    console.error('✖ Kunde inte starta:', e.message);
    process.exit(1);
  });
