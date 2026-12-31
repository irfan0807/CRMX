import { User } from '@super-crm/database';

/** The address kept on a deleted account, so the real one can be used for a new account. */
export const archivedEmail = (email: string, id: unknown) => `${email} (deleted ${String(id)})`;

/**
 * Frees an email address still held by a deleted account. Accounts deleted before addresses were
 * freed at deletion are handled here too, so no data migration is needed.
 */
export async function releaseDeletedEmail(tenantId: unknown, email: string) {
  const held = await User.find({ tenantId: tenantId as any, email, deletedAt: { $ne: null } }).select('_id email').lean();
  for (const u of held) await User.updateOne({ _id: u._id }, { email: archivedEmail(u.email, u._id) });
}
