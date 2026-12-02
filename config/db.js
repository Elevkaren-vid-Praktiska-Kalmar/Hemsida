const mongoose = require('mongoose');

let connecting = null;

module.exports = function connectDB() {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!connecting) {
    mongoose.set('strictQuery', true);
    connecting = mongoose
      .connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        minPoolSize: 0,
        maxPoolSize: 1,
      })
      .then(() => console.log('✔ Ansluten till MongoDB Atlas'))
      .catch((e) => {
        connecting = null;
        throw e;
      });
  }
  return connecting;
};
