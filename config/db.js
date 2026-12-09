const mongoose = require('mongoose');

let connecting = null;

module.exports = function connectDB() {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!connecting) {
    mongoose.set('strictQuery', true);
    connecting = mongoose
      .connect(process.env.MONGODB_URI, {
        // Always use the intended application database, even if the URI ends in /test.
        dbName: process.env.MONGODB_DATABASE || 'Webbplats',
        serverSelectionTimeoutMS: 10000,
        minPoolSize: 0,
        maxPoolSize: 1,
      })
      .then(() => console.log('✔ Ansluten till MongoDB Atlas'))
      .finally(() => {
        // A fulfilled promise is not a permanent guarantee of connectivity.
        // On a later disconnect, allow Mongoose to establish a fresh connection.
        connecting = null;
      });
  }
  return connecting;
};
