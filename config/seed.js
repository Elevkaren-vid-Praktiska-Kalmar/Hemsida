const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Member = require('../models/Member');
const Post = require('../models/Post');
const Setting = require('../models/Setting');

module.exports = async function seed() {
  // --- Första administratören (sparas i databasen med krypterat lösenord) ---
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (email && password) {
    if (!(await User.exists({ email }))) {
      await User.create({
        email,
        name: process.env.ADMIN_NAME || 'Administratör',
        passwordHash: await bcrypt.hash(password, 12),
        role: 'superadmin',
        permissions: Object.fromEntries(User.PERMISSION_KEYS.map((key) => [key, true])),
      });
      console.log(`✔ Administratör skapad i databasen: ${email}`);
    }
  }
  if ((await User.countDocuments()) === 0) {
    console.warn('⚠ Det finns ingen administratör. Sätt ADMIN_EMAIL och ADMIN_PASSWORD i .env och starta om.');
  }

  // Migrera äldre konton utan roll. De behåller sina tidigare fulla adminrättigheter,
  // men blir vanliga konton som huvudadministratören kan begränsa.
  const fullPermissions = Object.fromEntries(User.PERMISSION_KEYS.map((key) => [key, true]));
  await User.collection.updateMany(
    { role: { $exists: false } },
    { $set: { role: 'custom', permissions: fullPermissions } }
  );

  // ADMIN_EMAIL utses till huvudadministratör. Om den inte är satt används äldsta kontot.
  const primaryAdmin =
    (email && (await User.findOne({ email }))) ||
    (await User.findOne().sort({ createdAt: 1, _id: 1 }));
  if (primaryAdmin) {
    await User.updateOne(
      { _id: primaryAdmin._id },
      { $set: { role: 'superadmin', permissions: fullPermissions } }
    );
  }

  // --- Inställningar ---
  await Setting.get();

  // --- Styrelsen ---
  if ((await Member.countDocuments()) === 0) {
    await Member.insertMany(
      [
        { role: 'Ordförande', name: 'Florian König', email: 'florian.konig@praktiskaelevkaren.se' },
        { role: 'Vice ordförande', name: 'X', email: '' },
        { role: 'Sekreterare', name: 'Lilly Lundgren', email: 'lilly.lundgren@elev.praktiska.se' },
        { role: 'Ekonomiansvarig', name: 'Ess Rudsby', email: 'ess.rudsby@elev.praktiska.se' },
        { role: 'Medlemsansvarig', name: 'Elias Lennartsson', email: 'elias.lennartsson@elev.praktiska.se' },
        { role: 'Biståndsansvarig', name: 'X', email: '' },
      ].map((m, i) => ({ ...m, order: i }))
    );
    console.log('✔ Styrelsen inlagd i databasen');
  }

  // --- Första nyheten ---
  if ((await Post.countDocuments()) === 0) {
    await Post.create({
      title: 'Välkommen till Elevkåren!',
      slug: 'valkommen-till-elevkaren',
      summary: 'Nu har Elevkåren vid Praktiska Gymnasiet Kalmar fått en egen webbplats. Här hittar du nyheter, styrelsen och allt om hur du blir medlem.',
      category: 'Nyheter',
      status: 'published',
      publishedAt: new Date(),
      author: 'Elevkåren',
      content:
        '<p>Välkommen till Elevkårens nya webbplats! Här samlar vi allt som rör elevkåren på Praktiska Gymnasiet Kalmar – nyheter, evenemang, information om styrelsen och hur du blir medlem.</p>' +
        '<h2>Varför en elevkår?</h2><p>Elevkåren är elevernas röst. Vi arbetar för att alla ska trivas, känna sig delaktiga och få vara med och påverka skolvardagen.</p>' +
        '<h2>Bli medlem</h2><p>Ju fler vi är, desto starkare röst har vi. Gå till sidan <a href="/bli-medlem.html">Bli medlem</a> och registrera dig – det tar bara någon minut.</p>' +
        '<p><em>Det här är en exempelartikel. Logga in i adminpanelen för att redigera eller ta bort den.</em></p>',
    });
    console.log('✔ Exempelnyhet inlagd i databasen');
  }
};
