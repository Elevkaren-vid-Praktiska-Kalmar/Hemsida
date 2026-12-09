const mongoose = require('mongoose');

const PERMISSION_KEYS = Object.freeze([
  'dashboard',
  'posts',
  'gallery',
  'confessions',
  'board',
  'messages',
  'settings',
  'users',
  'admin_manage',
  'admin_create',
  'membership',
  'analytics',
  'comments',
  'reports',
  'avatars',
  'sessions',
]);

const permissionFields = Object.fromEntries(
  PERMISSION_KEYS.map((key) => [key, { type: Boolean, default: false }])
);

const schema = new mongoose.Schema(
  {
    name: { type: String, default: 'Administratör', trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    firstName: { type: String, default: '', maxlength: 60 },
    lastName: { type: String, default: '', maxlength: 60 },
    phone: { type: String, default: '', maxlength: 40 },
    schoolClass: { type: String, default: '', maxlength: 40 },
    selfRegistered: { type: Boolean, default: false },
    personalAnalytics: { type: Boolean, default: false },
    analyticsConsentAt: {type: Date, default: null},
    authVersion: { type: Number, default: 0 },
    avatarColor: { type: String, enum: ['navy','wine','forest','violet'], default: 'navy' },
    avatarKey: {type:String,default:'',index:true},
    avatarData: {type:Buffer,select:false},
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['superadmin', 'custom'], default: 'custom' },
    permissions: permissionFields,
  },
  { timestamps: true }
);

const User = mongoose.model('User', schema);
User.PERMISSION_KEYS = PERMISSION_KEYS;

module.exports = User;
