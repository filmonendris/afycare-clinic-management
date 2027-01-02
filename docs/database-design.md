# AfyaCare – Database Design

## Database Engine
- **MySQL 8** (verified local version: 8.0.46)
- **ORM**: Prisma `6.19.3` (`prisma-client-js`)

## Conventions
- **Primary keys**: UUIDs (`CHAR(36)`) for internal identifiers (except `sessions.sid` which uses `VARCHAR(128)`).
- **Timestamps**: Stored in UTC (`DATETIME(3)`); displayed in `Africa/Addis_Ababa`.
- **Financial amounts** (future billing tables): `DECIMAL(12, 2)` in `ETB`.
- **Deletion policy**: Preserve historical, clinical, and financial records. Staff accounts are deactivated (`isActive = false`) rather than hard-deleted.

## Implemented Foundation Schema (Step 3)

### `roles` (`Role`)
- `id` (`CHAR(36)`, PK)
- `name` (`VARCHAR(50)`, unique): `SUPER_ADMIN`, `MANAGER`, `RECEPTION`, `DOCTOR`, `NURSE`, `CASHIER`
- `description` (`VARCHAR(255)`)
- `createdAt`, `updatedAt` (`DATETIME(3)`)

### `users` (`User`)
- `id` (`CHAR(36)`, PK)
- `username` (`VARCHAR(64)`, unique)
- `passwordHash` (`VARCHAR(255)`) — salted `scrypt` hash (never plaintext)
- `fullName` (`VARCHAR(150)`)
- `isActive` (`BOOLEAN`, default `true`, indexed)
- `failedLoginAttempts` (`INT`, default `0`) — progressive temporary lockout counter (Phase 4A)
- `lockedUntil` (`DATETIME(3)`, nullable) — temporary lockout expiry timestamp (Phase 4A)
- `mustChangePassword` (`BOOLEAN`, default `false`) — forces password change on next sign-in (Phase 4A)
- `lastLoginAt` (`DATETIME(3)`, nullable) — last successful sign-in timestamp (Phase 4A)
- `createdAt`, `updatedAt` (`DATETIME(3)`)

### `user_roles` (`UserRole`)
- `id` (`CHAR(36)`, PK)
- `userId` (`CHAR(36)`, FK → `users.id`, `ON DELETE CASCADE`)
- `roleId` (`CHAR(36)`, FK → `roles.id`, `ON DELETE RESTRICT`)
- `createdAt` (`DATETIME(3)`)
- Unique constraint on `(userId, roleId)`; index on `roleId`
- Supports multiple roles per staff member.

### `sessions` (`Session`)
- `sid` (`VARCHAR(128)`, PK)
- `userId` (`CHAR(36)`, nullable FK → `users.id`, `ON DELETE CASCADE`, indexed)
- `data` (`TEXT`)
- `expiresAt` (`DATETIME(3)`, indexed for cleanup)
- `createdAt`, `updatedAt` (`DATETIME(3)`)
- Note: Prisma defines persistence only; Express session-store integration will be implemented explicitly in Step 4.

### `audit_logs` (`AuditLog`)
- `id` (`CHAR(36)`, PK)
- `actorUserId` (`CHAR(36)`, nullable FK → `users.id`, `ON DELETE SET NULL`, indexed)
- `action` (`VARCHAR(100)`, indexed)
- `entityType` (`VARCHAR(100)`)
- `entityId` (`VARCHAR(64)`, nullable)
- `requestId` (`VARCHAR(64)`, indexed)
- `metadata` (`JSON`, nullable — strictly redacted; never stores passwords, session IDs, or clinical content)
- `createdAt` (`DATETIME(3)`, indexed; no `updatedAt`)
- Composite index on `(entityType, entityId)`
- Designed for append-only behavior at the application layer (no update or delete endpoints).

## Planned Domain Entities (Not Yet Implemented)
- `Patient`
- `Appointment`
- `Visit`
- `VitalSign`
- `Consultation`
- `Diagnosis`
- `Prescription`
- `Invoice`
- `Payment`

These clinical and financial entities will be reviewed and designed before creating migrations.
