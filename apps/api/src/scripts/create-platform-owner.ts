/**
 * Creates the platform owner account (the "super admin" who sets up customer companies).
 * Run once on a new server:
 *
 *   docker compose -f docker-compose.prod.yml exec -e CRMX_PLATFORM_EMAIL=you@yourco.com api \
 *     node dist/scripts/create-platform-owner.js
 *
 * Set CRMX_PLATFORM_PASSWORD to choose the password; otherwise a random one is printed once.
 * Running it again for the same email changes nothing.
 */
import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import { config } from '../config';
import { hashPassword } from '../services/password';
import { db } from '../config/database';

const PLATFORM_PERMISSIONS = ['*', 'tenants:read', 'tenants:manage'];

async function main() {
  const email = (process.env.CRMX_PLATFORM_EMAIL || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set CRMX_PLATFORM_EMAIL to the platform owner\'s email address');
  }
  const chosen = process.env.CRMX_PLATFORM_PASSWORD;
  if (chosen && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/.test(chosen)) {
    throw new Error('CRMX_PLATFORM_PASSWORD needs 12+ characters with upper and lower case letters, a number and a symbol');
  }

  await mongoose.connect(config.mongodbUri);

  const tenant =
    (await db.Tenant.findOne({ slug: 'crmx-platform' })) ||
    (await db.Tenant.create({ name: 'CRMX Platform', slug: 'crmx-platform', isActive: true }));
  const role = await db.Role.findOneAndUpdate(
    { tenantId: tenant._id, name: 'Platform Owner' },
    { $setOnInsert: { tenantId: tenant._id, name: 'Platform Owner', permissions: PLATFORM_PERMISSIONS, isSystem: true } },
    { upsert: true, new: true },
  );

  const existing = await db.User.findOne({ tenantId: tenant._id, email });
  if (existing) {
    console.log(`The platform owner ${email} already exists. Nothing changed.`);
    return;
  }

  const password = chosen || `${randomBytes(12).toString('base64url')}a1!A`;
  await db.User.create({
    tenantId: tenant._id,
    email,
    passwordHash: await hashPassword(password, config.security.bcryptRounds),
    firstName: 'Platform',
    lastName: 'Owner',
    roleId: role!._id,
    status: 'ACTIVE',
  });
  console.log(`Created the platform owner ${email}.`);
  if (!chosen) console.log(`Password (shown once, change it after signing in): ${password}`);
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    process.exit();
  });
