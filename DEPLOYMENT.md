# CareTrack + FastAid — Vercel and Supabase setup

This project is prepared for a static HTML/CSS/JavaScript frontend on Vercel, with a Node.js Vercel Function in `api/api.js` and Supabase Auth/PostgreSQL behind that function. The existing interface and styling were retained. No deployment or hosted database changes have been made.

## Before using real data

The migration and application have only received local structural and static checks. Supabase Auth, PostgreSQL permissions, email delivery, and persistence have not been integration-tested. CareTrack stores category snapshots as JSON in one shared workspace; concurrent edits can overwrite another user's newer snapshot. This is not yet a clinically validated or compliance-certified health-record system. Do not put real patient data into it until the organization has completed an appropriate security, privacy, backup/restore, access-control, audit, and regulatory review.

## 1. Create and configure a Supabase test project

1. Create a separate Supabase project for testing; do not begin with a production project or real patient information.
2. Review `sql/001_initial_schema.sql`, then run it in that test project's SQL Editor. `sql/schema.sql` is a deprecated MySQL artifact retained only as a pointer and must not be executed.
3. In Supabase Auth settings, set the Site URL to the Vercel preview/deployment URL you intend to test, and allow that URL in the redirect URL list. Configure email confirmation and an email provider before testing sign-up; registration expects users to confirm their email.
4. Create the first administrator manually. Create/confirm its Auth user through the Supabase dashboard, copy that user's UUID, then insert a matching profile using the SQL Editor, for example:

   ```sql
   insert into public.profiles (id, email, full_name, role, verified_status, workspace_id)
   values ('AUTH_USER_UUID', 'admin@example.com', 'Project Administrator', 'admin', 'approved', 'caretrack-default');
   ```

   Replace the sample UUID, email, and name with the test administrator's values. Keep this account private. After the first admin can sign in, use the app's admin workflow to provision CareTrack staff; the CareTrack staff accounts are not public self-signups.

The SQL enables RLS, revokes direct table access from `anon` and `authenticated`, and defines no broad browser policies. The Vercel Function uses the service-role key, which has elevated database access; never expose it in frontend code. The function must remain the only application data path and its authorization checks require security review before production.

## 2. Set secrets privately

For local work, copy `.env.example` to `.env.local` and replace the placeholders with the project's Supabase URL, anon key, and service-role key. `.env.local` is ignored by Git. Do not paste secrets into chat, source files, screenshots, or committed configuration.

In Vercel, add these three variables under the project's private Environment Variables settings:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only; never add a `NEXT_PUBLIC_`-style prefix or put it in any `public/` file.

Set the appropriate values independently for Development, Preview, and Production. Use a test Supabase project for Preview until integration checks pass. After adding or changing variables, create a new build so the Function receives them.

## 3. Vercel project settings

Import the repository into Vercel when you are ready. Use the repository root as the project root and the `Other` framework preset. The checked-in `vercel.json` specifies:

- Build command: `node scripts/build-static.js`
- Output directory: `public`
- Serverless endpoint: `/api/api` (implemented by `api/api.js`)

Do not configure a Docker/Render service. Vercel should serve the pages directly from `public/` and recognize the root `api/` function. No deployment was started as part of this preparation.

## 4. Local checks

From the project root:

```sh
npm install
npm run build
npm run check
npm test
```

`npm run build` copies the root shared-login source files into `public/`. `npm run check` syntax-checks key JavaScript files; the current broader verification also syntax-checks all JavaScript under `api/`, `public/`, `scripts/`, and `tests/`. `npm test` checks deployment files, local HTML references, PHP remnants, API action contracts, environment placeholders, and SQL security structure. These checks do not connect to Supabase.

## 5. Security and behavior notes to address before production

- The initial admin profile must be created manually as described above. Do not make a public admin signup route.
- Volunteer signups remain pending until an admin approves them. Submitted credentials are not independently verified by the application.
- CareTrack's cloud sync stores JSON snapshots and merges local and remote records by ID during initial load. Near-simultaneous writes to a category can still overwrite changes; there is no conflict resolution, audit trail, or version history yet.
- The app uses a shared `caretrack-default` workspace for provisioned staff. Review whether every CareTrack role should see every record before using real data.
- Configure secure email delivery and test signup/confirmation, login, password change, logout, volunteer approval, request lifecycle, notifications, and multiple-user CareTrack sync against a disposable test project.
- Confirm backups and a restore drill, retention rules, audit logging, rate limiting/abuse protections, and incident response before production use.

## Official configuration references

- [Vercel build and output directory settings](https://vercel.com/docs/builds/configure-a-build)
- [Vercel routing](https://vercel.com/docs/routing/rewrites)
- [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
