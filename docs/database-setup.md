# AfyaCare – Local Database Setup & Migration Guide

## 1. Local Databases
Keep development and automated test databases strictly separate:
- `afyacare_dev` — local development only
- `afyacare_test` — automated database tests only (never run tests against `afyacare_dev`)

Bind MySQL to localhost (`127.0.0.1`) only. Never expose port `3306` publicly.

Create the two databases and a dedicated least-privileged local user (replace placeholders with strong local-only passwords):

```sql
CREATE DATABASE IF NOT EXISTS afyacare_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS afyacare_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'afyacare_app'@'localhost' IDENTIFIED BY '<STRONG_LOCAL_PASSWORD>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON afyacare_dev.* TO 'afyacare_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON afyacare_test.* TO 'afyacare_app'@'localhost';
FLUSH PRIVILEGES;
```

*(Note: `CREATE`, `ALTER`, `INDEX`, and `REFERENCES` on `afyacare_*` are needed for Prisma migrations; avoid granting `DROP`, `SUPER`, or global `*.*` privileges.)*

## 2. Environment Configuration
Copy `.env.example` to `.env` (never commit `.env`):

```dotenv
NODE_ENV=development
PORT=5000
DATABASE_URL="mysql://afyacare_app:<PASSWORD>@127.0.0.1:3306/afyacare_dev"
TEST_DATABASE_URL="mysql://afyacare_app:<PASSWORD>@127.0.0.1:3306/afyacare_test"
SESSION_SECRET=<LOCAL_DEV_SECRET>
FRONTEND_URL=http://localhost:5173
```

## 3. Migration Workflow
1. Inspect the migration SQL in `backend/prisma/migrations/` before applying.
2. Confirm `DATABASE_URL` points to `afyacare_dev` (not production or another clinic database).
3. Apply migrations safely:
   ```bash
   npm --prefix backend run prisma:migrate:deploy
   ```
4. Never run `prisma migrate reset`, `prisma db push --force-reset`, or `DROP DATABASE` against a database containing real records.

## 4. Seed Workflow
Seed only the six initial clinic roles (`SUPER_ADMIN`, `MANAGER`, `RECEPTION`, `DOCTOR`, `NURSE`, `CASHIER`). The seed is idempotent and creates no default admin or patient data:

```bash
npm --prefix backend run prisma:seed
```

## 5. Running Database Tests
Ensure `TEST_DATABASE_URL` points to `afyacare_test` (enforced in `backend/tests/database.test.ts`):

```bash
npm --prefix backend run prisma:migrate:test
npm --prefix backend run test:db
```

- `npm --prefix backend run prisma:migrate:test` loads `.env` / `backend/.env`, reads and validates **only** `TEST_DATABASE_URL` (never falls back to `DATABASE_URL`), targets only local `afyacare_test`, and runs `prisma migrate deploy`.
- `npm --prefix backend run test:db` loads `.env` / `backend/.env`, verifies `TEST_DATABASE_URL` points to local `afyacare_test`, and fails immediately if `TEST_DATABASE_URL` is missing or unsafe.

## 6. Backup & Recovery (Local Clinic Standard)
- Schedule regular `mysqldump --single-transaction --routines --triggers afyacare_dev` backups to encrypted local/offline storage outside the repository.
- Verify backups periodically by restoring into a separate scratch database and checking row counts and application startup.
