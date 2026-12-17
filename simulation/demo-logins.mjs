// Gives the demo its three sign-ins: the CRMX platform owner, and one admin at each customer
// company. Passwords are made fresh on every run and only printed to this terminal; nothing
// is written to the repo. Run it against a local demo database only.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
const require = createRequire(new URL('../packages/database/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const uri = process.env.MONGODB_URI;
if (!uri || !/127\.0\.0\.1|localhost/.test(uri)) throw new Error('Set MONGODB_URI to a local demo database');
await mongoose.connect(uri);
const db = mongoose.connection.db;
const platformEmail = process.env.CRMX_PLATFORM_EMAIL || 'admin@demo.crmx.com';
const fresh = () => `Demo-${randomBytes(6).toString('base64url')}9`;

const out = [];
const setPassword = async (user, label) => {
  const pw = fresh();
  await db.collection('users').updateOne({ _id: user._id }, { $set: { passwordHash: await bcrypt.hash(pw, 10), status: 'ACTIVE' } });
  await db.collection('sessions').deleteMany({ userId: user._id });
  out.push({ label, email: user.email, password: pw });
};

const platform = await db.collection('users').findOne({ email: platformEmail });
if (platform) await setPassword(platform, 'CRMX platform owner (super admin)');
const platformTenant = platform?.tenantId;
for (const t of await db.collection('tenants').find({ deletedAt: null, _id: { $ne: platformTenant } }).sort({ name: 1 }).toArray()) {
  const role = await db.collection('roles').findOne({ tenantId: t._id, name: 'Admin' });
  if (!role) continue;
  // The company's own admin (not a consultant added by the platform owner)
  const admins = await db.collection('users').find({ tenantId: t._id, roleId: role._id, deletedAt: null }).sort({ createdAt: 1 }).toArray();
  const admin = admins.find((a) => t.domain && a.email.endsWith(`@${t.domain}`)) || admins[0];
  if (admin) await setPassword(admin, `${t.name} admin`);
}
await mongoose.disconnect();
console.log('\nDemo sign-ins (made just now, for this demo database only):');
for (const o of out) console.log(`  ${o.label.padEnd(42)} ${o.email.padEnd(40)} ${o.password}`);
