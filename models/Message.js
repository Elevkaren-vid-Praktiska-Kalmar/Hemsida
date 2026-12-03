const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: 120 },
    email: { type: String, required: true, maxlength: 200 },
    subject: { type: String, default: '', maxlength: 200 },
    message: { type: String, required: true, maxlength: 5000 },
    kind: { type: String, enum: ['general', 'access', 'correction', 'deletion', 'other_privacy'], default: 'general' },
    status: { type: String, enum: ['new', 'in_progress', 'done'], default: 'new' },
    identityVerified: { type: Boolean, default: false },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Message', schema);
