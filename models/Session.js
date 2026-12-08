const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  sid: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  version: { type: Number, default: 0 },
  device: { type: String, default: 'Okänd enhet', maxlength: 100 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('Session', schema);
