const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    reactionVotes: {type:Map,of:String,select:false,default:undefined},
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true },
    summary: { type: String, default: '', maxlength: 500 },
    content: { type: String, default: '' },
    image: { type: String, default: '' },
    category: { type: String, default: 'Nyheter', trim: true, maxlength: 50 },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    publishedAt: { type: Date, default: Date.now },
    author: { type: String, default: '' },
  },
  { timestamps: true }
);
schema.index({ status: 1, publishedAt: -1 });

module.exports = mongoose.model('Post', schema);
