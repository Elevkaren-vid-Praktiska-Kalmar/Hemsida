const mongoose = require('mongoose');
// Daily counters only; no URLs, link targets, IPs or raw browser identifiers.
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  day: { type: String, required: true },
  pageViews: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  seconds: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
schema.index({ userId: 1, day: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('AccountAnalytics', schema);
