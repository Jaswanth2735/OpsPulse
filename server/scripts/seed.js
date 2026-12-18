const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const User = require('../src/models/User');

const SEED_ROLES = [
  { role: 'admin', envVar: 'DEMO_ADMIN_PASS' },
  { role: 'operator', envVar: 'DEMO_OPERATOR_PASS' },
  { role: 'viewer', envVar: 'DEMO_VIEWER_PASS' },
];

async function seedUsers() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri || !mongoUri.trim()) {
    throw new Error('MONGO_URI environment variable is required to run the seed script.');
  }

  const missingPasswords = SEED_ROLES
    .filter(({ envVar }) => !process.env[envVar] || !process.env[envVar].trim())
    .map(({ envVar }) => envVar);

  if (missingPasswords.length > 0) {
    throw new Error(`Missing required demo password environment variables: ${missingPasswords.join(', ')}`);
  }

  let openedConnection = false;

  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
      openedConnection = true;
    }

    for (const { role, envVar } of SEED_ROLES) {
      const email = `${role}@opspulse.com`;
      const name = role.charAt(0).toUpperCase() + role.slice(1);

      // Idempotent check: skip existing users without overwriting passwords or roles
      const existing = await User.findOne({ email });
      if (existing) {
        console.log(`User ${email} already exists, skipping ${name}.`);
        continue;
      }

      // Pass plaintext password; the User pre-save hook hashes it
      const user = new User({
        name,
        email,
        password: process.env[envVar],
        role,
      });

      await user.save();
      console.log(`Seeded user ${name} (${email})`);
    }
  } finally {
    if (openedConnection && mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

if (require.main === module) {
  seedUsers()
    .then(() => {
      process.exit(0);
    })
    .catch((error) => {
      console.error('Seeding users failed:', error.message);
      process.exit(1);
    });
}

module.exports = seedUsers;
