/** Account roles. Staff roles gate the admin console; stored comma-separated by Better Auth's admin plugin. */
export const USER_ROLES = ['user', 'moderator', 'support', 'finance', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const STAFF_ROLES: readonly UserRole[] = ['moderator', 'support', 'finance', 'admin'];

export function parseRoles(role: string | null | undefined): UserRole[] {
  const roles = (role ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter((r): r is UserRole => (USER_ROLES as readonly string[]).includes(r));
  return roles.length ? [...new Set(roles)] : ['user'];
}

export function isStaff(roles: readonly UserRole[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r));
}
