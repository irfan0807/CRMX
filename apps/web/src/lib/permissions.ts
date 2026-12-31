/**
 * The same rules the API applies, so the screen shows what the person may really do:
 * "*" is a company admin, "<resource>:manage" covers everything on that resource, and
 * "<resource>:write" covers create and update. Managing customer companies ("tenants") is
 * never implied by a wildcard.
 */
export function grantsPermission(held: string[] | undefined, permission: string): boolean {
  if (!held) return false;
  if (held.includes(permission)) return true;
  const [resource, action] = permission.split(':');
  if (resource === 'tenants') return false;
  if (held.includes('*') || held.includes('admin:*')) return true;
  if (held.includes(`${resource}:manage`) || held.includes(`${resource}:*`)) return true;
  return (action === 'create' || action === 'update') && held.includes(`${resource}:write`);
}
