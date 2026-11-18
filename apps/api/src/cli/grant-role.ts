/**
 * Bootstrap staff accounts (the first admin cannot be granted through the API).
 * Usage: pnpm --filter @pikzu/api grant-role <email> <role[,role]>
 *   roles: user | moderator | support | finance | admin
 */
import { parseRoles, USER_ROLES } from '@pikzu/contracts';
import { createPrismaClient } from '@pikzu/db';

const [email, roleArg] = process.argv.slice(2);
if (!email || !roleArg) {
  console.error('usage: grant-role <email> <role[,role]>');
  process.exit(2);
}
const requested = roleArg.split(',').map((r) => r.trim());
const unknown = requested.filter((r) => !(USER_ROLES as readonly string[]).includes(r));
if (unknown.length) {
  console.error(`unknown role(s): ${unknown.join(', ')} (allowed: ${USER_ROLES.join(', ')})`);
  process.exit(2);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const db = createPrismaClient({ url, maxConnections: 1 });
try {
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) {
    console.error(`no user with email ${email}; sign up first`);
    process.exitCode = 1;
  } else {
    const role = parseRoles(requested.join(',')).join(',');
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { role } }),
      db.auditLog.create({
        data: {
          actorUserId: null,
          action: 'role.grant_cli',
          targetType: 'user',
          targetId: user.id,
          metadata: { role },
        },
      }),
    ]);
    console.warn(`${email} → ${role}`);
  }
} finally {
  await db.$disconnect();
}
