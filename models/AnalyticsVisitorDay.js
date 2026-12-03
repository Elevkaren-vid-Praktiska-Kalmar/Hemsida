const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  day: { type: String, required: true },
  visitorHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
schema.index({ day: 1, visitorHash: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('AnalyticsVisitorDay', schema);
