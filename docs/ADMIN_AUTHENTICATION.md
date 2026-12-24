# Administrator authentication

## First sign-in

Start MariaDB. From C:\content-recommendation-system in PowerShell run npm.cmd run db:migrate and npm.cmd run db:seed. These commands already ran in this workspace. See DATABASE_SCHEMA.md for credential handling.

1. Run the following command once if database/.env.super does not exist.

    Copy-Item database/.env.super.example database/.env.super

2. Open database/.env.super locally. Set SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD. Use a unique generated password of at least 12 characters and at most 72 UTF-8 bytes. Quote dotenv values containing #. Never send the file or password to chat.
3. Run npm.cmd run create:super-admin. An existing Super Admin is left unchanged. An ordinary account with that email is rejected.
4. Store the login in a password manager and clear the bootstrap password from the file. Visit http://localhost:3001/login. If services are stopped, use npm.cmd run dev once.

## Sessions

Express checks the exact configured ADMIN_URL origin and X-Admin-Request header on every mutation. The header value is 1. Credentialed CORS is restricted to ADMIN_URL and FRONTEND_URL. Configure trusted origins only. Keep the portal and API on the same site and use localhost consistently. Cookies are shared between ports on localhost, so run only trusted services there.

bcrypt cost 12 protects passwords. Login is limited to 20 requests per minute per IP per process. crs_a is a ten-minute signed access JWT. crs_r is a random refresh credential with an absolute seven-day family deadline. Both cookies use HttpOnly and SameSite Strict. NODE_ENV=production enables Secure. Use HTTPS and a dedicated trusted host in production. Keep JWT_SECRET private and random (at least 48 characters). Changing the signing secret invalidates access JWTs. Revoke token families separately if necessary.

Express checks live family, account, role and module state on each protected request. Refresh rotates the stored hash in a transaction. Reuse invalidates the family. Multiple browser tabs refreshing concurrently can therefore require another login. Logout revokes the family. Password changes and resets revoke all sessions. Never log cookie values.

## Access

The server checks /auth/me before rendering an authenticated workspace. The browser may renew once when the access token expires. Express authorizes all data access independently. Profile access is available to every active signed-in admin. The system role has full access. Non-system roles receive explicit module.action grants. Dashboard cards, activity and diagnostics require their respective view permissions. Role grants require roles.manage and cannot exceed the caller's permissions. Only Super Admin can assign roles, change assigned accounts and roles or edit core modules. Keep one active Super Admin. Reserved slugs and built-in routes are immutable.

Routes include /login, /dashboard, /roles, /roles/create, /roles/[id]/edit, /modules, /admin-management, /profile, /audit-logs, /system-health and /settings. Settings displays the current session policy. New internal destinations are hidden until implemented. Notifications, data imports and model training are outside this phase.

## Verification

Use npm.cmd run lint, npm.cmd run build and npm.cmd test. For npm.cmd run test:admin use an empty local admin database after migration and seed, all services running and Chrome installed. The script refuses to proceed if administrators exist. It creates random test accounts, exercises the API and Chrome, and removes fixture identities. Real audit events and ID sequence gaps remain. Local screenshots are ignored. The role and parent selection lists load up to 500 records. Before scaling out, add shared rate limiting, an audit retention policy and distributed session coordination.