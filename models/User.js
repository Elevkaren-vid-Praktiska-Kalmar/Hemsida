const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    name: { type: String, default: 'Administratör', trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', schema);
