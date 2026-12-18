const mongoose = require('mongoose');

const connectDatabase = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error('MONGO_URI environment variable is required but not set');
  }

  await mongoose.connect(mongoUri);

  console.log('MongoDB connected successfully');
};

module.exports = connectDatabase;
