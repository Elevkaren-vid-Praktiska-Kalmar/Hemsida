const bcrypt = require('bcryptjs');
const User = require('../models/User');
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
      console.log('✔ Huvudadministratör skapad i databasen');
    }
  }
  if ((await User.countDocuments()) === 0) {
    console.warn('⚠ Det finns ingen administratör. Sätt ADMIN_EMAIL och ADMIN_PASSWORD i .env och starta om.');
  }

  // Migrera äldre konton utan roll. De behåller sina tidigare fulla adminrättigheter,
  // men blir vanliga konton som huvudadministratören kan begränsa.
  const fullPermissions = Object.fromEntries(User.PERMISSION_KEYS.map((key) => [key, true]));
  await User.collection.updateMany(
    { role: { $exists: false }, selfRegistered: { $ne: true } },
    { $set: { role: 'custom', permissions: fullPermissions } }
  );

  // Public signup cannot grant admin privileges, even if older records have permission flags.
  await User.updateMany({selfRegistered:true}, {$set:{role:'custom',permissions:Object.fromEntries(User.PERMISSION_KEYS.map(k=>[k,false]))}});
  // Never promote a publicly registered account, even if the configured admin is absent.
  const primaryAdmin =
    (email && (await User.findOne({ email, selfRegistered: { $ne: true } }))) ||
    (await User.findOne({ role: 'superadmin', selfRegistered: { $ne: true } }).sort({ createdAt: 1, _id: 1 }));
  if (primaryAdmin) {
    await User.updateOne(
      { _id: primaryAdmin._id },
      { $set: { role: 'superadmin', permissions: fullPermissions } }
    );
  }

  // --- Inställningar ---
  await Setting.get();

  // --- Styrelsen ---
  // Inga exempelpersoner läggs in automatiskt. Styrelsen skapas av en
  // administratör via den behörighetsskyddade adminpanelen.
  
  // Nyheter skapas endast manuellt i adminpanelen.
};
