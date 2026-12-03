const mongoose = require('mongoose');

const PERMISSION_KEYS = Object.freeze([
  'dashboard',
  'posts',
  'board',
  'messages',
  'settings',
  'users',
  'membership',
  'analytics',
]);

const permissionFields = Object.fromEntries(
  PERMISSION_KEYS.map((key) => [key, { type: Boolean, default: false }])
);

const schema = new mongoose.Schema(
  {
    name: { type: String, default: 'Administratör', trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['superadmin', 'custom'], default: 'custom' },
    permissions: permissionFields,
  },
  { timestamps: true }
);

const User = mongoose.model('User', schema);
User.PERMISSION_KEYS = PERMISSION_KEYS;

module.exports = User;
