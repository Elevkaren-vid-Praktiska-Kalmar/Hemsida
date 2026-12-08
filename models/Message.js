const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: 120 },
    email: { type: String, required: true, maxlength: 200 },
    subject: { type: String, default: '', maxlength: 200 },
    message: { type: String, required: true, maxlength: 5000 },
    read: { type: Boolean, default: false },
    trashedAt: {type: Date, default: null},
    purgeAt: {type: Date},
    category: { type: String, enum: ['general', 'membership', 'privacy', 'technical', 'other'], default: 'general' },
    status: { type: String, enum: ['new', 'in_progress', 'answered', 'closed'], default: 'new' },
    priority: { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },
    requestType: { type: String, default: '' },
    identityVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

schema.index({purgeAt:1},{expireAfterSeconds:0});
schema.index({trashedAt:1,createdAt:-1});
module.exports = mongoose.model('Message', schema);
