'use client';

import { createAuthClient } from 'better-auth/react';

/** Better Auth client; same-origin through the /v1 rewrite so cookies stay first-party. */
export const authClient = createAuthClient({ basePath: '/v1/auth' });
