const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  key: { type: String, default: 'site', unique: true },
  memberLink: { type: String, default: 'https://ebas.sverigeselevkarer.se/blimedlem/praktiska' },
  websiteRegistrationEnabled: { type: Boolean, default: true },
  analyticsEnabled: { type: Boolean, default: true },
  noticeEnabled: { type: Boolean, default: false },
  noticeTitle: { type: String, default: 'Information från elevkåren' },
  noticeText: { type: String, default: '' },
  noticeMinutes: { type: Number, default: 5, min: 1, max: 1440 },
  noticePages: { type: [String], default: ['home'] },
  heroTitle: { type: String, default: 'Vi gör skoltiden bättre.' },
  heroSubtitle: {
    type: String,
    default: 'Vi är Elevkåren vid Praktiska Gymnasiet Kalmar. Tillsammans skapar vi gemenskap, möjligheter och minnen för livet.',
  },
  heroImages: { type: [String], default: [] },
  aboutText: {
    type: String,
    default:
      'Elevkåren är elevernas röst på Praktiska Gymnasiet Kalmar. Vi arbetar för en trygg, rolig och rättvis skolvardag, där alla elever känner sig sedda och har möjlighet att påverka.',
  },
  contactEmail: { type: String, default: 'kontakt@praktiskaelevkaren.se' },
  phone: { type: String, default: '' },
  address: { type: String, default: 'Praktiska Gymnasiet Kalmar' },
  instagram: { type: String, default: '' },
  facebook: { type: String, default: '' },
  tiktok: { type: String, default: '' },
});

// Hämtar (eller skapar) den enda inställningsposten
schema.statics.get = function () {
  return this.findOneAndUpdate({ key: 'site' }, { $setOnInsert: { key: 'site' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
};

module.exports = mongoose.model('Setting', schema);
