const mongoose = require('mongoose');
const {moderationCase,moderationState}=require('./moderation-schema');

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
  'moderation',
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
    securityKeyCount:{type:Number,default:0,min:0,max:10},
    securityKeys:{type:[new mongoose.Schema({id:{type:String,required:true},publicKey:{type:String,required:true},counter:{type:Number,required:true},name:{type:String,required:true,maxlength:60},createdAt:{type:Date,required:true},lastUsedAt:Date,transports:[String],backedUp:Boolean},{_id:false})],select:false,default:undefined},
    twoFactorEnabled:{type:Boolean,default:false},
    twoFactorSecret:{type:String,select:false},
    twoFactorPending:{type:String,select:false},
    twoFactorPendingSid:{type:String,select:false},
    twoFactorPendingExpires:{type:Date,select:false},
    twoFactorRecovery:{type:[String],select:false,default:undefined},
    twoFactorLastStep:{type:Number,select:false},
    twoFactorAttemptWindow:{type:Number,select:false},
    twoFactorAttempts:{type:Number,select:false},
    moderationVersion:{type:Number,default:0},
    moderationCases:{type:[moderationCase],select:false,default:undefined},
    moderationState:{type:moderationState,default:undefined},
    avatarColor: { type: String, enum: ['navy','wine','forest','violet'], default: 'navy' },
    avatarKey: {type:String,default:'',index:true},
    avatarData: {type:Buffer,select:false},
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['superadmin', 'custom'], default: 'custom' },
    permissions: permissionFields,
  },
  { timestamps: true }
);

schema.index({'moderationState.banned':1});
schema.index({'moderationState.pendingAppeals':1});
const User = mongoose.model('User', schema);
User.PERMISSION_KEYS = PERMISSION_KEYS;

module.exports = User;
