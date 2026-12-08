// Återställer/skapar administratören från ADMIN_EMAIL och ADMIN_PASSWORD i .env
// Kör: npm run reset-admin
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Session = require('../models/Session');

(async () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!process.env.MONGODB_URI || !email || !password) {
    console.error('MONGODB_URI, ADMIN_EMAIL och ADMIN_PASSWORD måste vara satta i .env');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI,{dbName:process.env.MONGODB_DATABASE||'Webbplats'});
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.findOneAndUpdate(
    { email },
    {
      $set: {
        email,
        passwordHash,
        role: 'superadmin',
        permissions: Object.fromEntries(User.PERMISSION_KEYS.map((key) => [key, true])),
      },
      $inc: {authVersion:1},
      $setOnInsert: { name: process.env.ADMIN_NAME || 'Administratör' },
    },
    { upsert: true, new: true }
  );
  await Session.deleteMany({userId:user._id});
  console.log(`✔ Inloggning för ${email} är nu återställd.`);
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
