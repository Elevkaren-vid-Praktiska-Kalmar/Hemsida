const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  type: { type: String, enum: ['pageview', 'click', 'duration'], required: true },
  visitorHash: { type: String, required: true },
  path: { type: String, default: '' },
  target: { type: String, default: '' },
  seconds: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ createdAt: 1, type: 1 });
module.exports = mongoose.model('AnalyticsRecentEvent', schema);
