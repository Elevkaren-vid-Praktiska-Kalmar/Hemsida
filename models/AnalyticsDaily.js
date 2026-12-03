const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  day: { type: String, required: true, unique: true, index: true },
  pageViews: { type: Number, default: 0 },
  uniqueVisitors: { type: Number, default: 0 },
  totalDurationSeconds: { type: Number, default: 0 },
  durationSamples: { type: Number, default: 0 },
  pageViewsByPath: { type: mongoose.Schema.Types.Mixed, default: {} },
  pageLabels: { type: mongoose.Schema.Types.Mixed, default: {} },
  clicksByTarget: { type: mongoose.Schema.Types.Mixed, default: {} },
  linkLabels: { type: mongoose.Schema.Types.Mixed, default: {} },
  durationByPath: { type: mongoose.Schema.Types.Mixed, default: {} },
  expiresAt: { type: Date, required: true },
  updatedAt: { type: Date, default: Date.now },
});

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('AnalyticsDaily', schema);
