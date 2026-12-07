import bcrypt from 'bcrypt';
import env from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import User from '../models/User.js';
import { strongPasswordSchema } from './validators.js';

async function seedAdmin() {
  const { name, email, password } = env.adminSeed;
  if (!email || !password) {
    throw new Error('ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD must be set in environment variables.');
  }

  strongPasswordSchema.parse(password);

  await connectDB();

  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error('A non-admin user already holds ADMIN_SEED_EMAIL.');
    }
    existing.name = name;
    existing.passwordHash = passwordHash;
    await existing.save();
    console.log(`Updated admin account: ${normalizedEmail}`);
  } else {
    await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
    });
    console.log(`Created admin account: ${normalizedEmail}`);
  }
}

seedAdmin()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('Admin seed failed:', err.message);
    await disconnectDB();
    process.exit(1);
  });
