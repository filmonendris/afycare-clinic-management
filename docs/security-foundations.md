# AfyaCare — Phase 4A Security Foundations

This document describes the security primitives implemented in Phase 4A to support upcoming authentication (Phase 4B) and staff management (Phase 4C).

## 1. Password Hashing (`backend/src/shared/utils/password.ts`)
- Uses Node.js built-in asynchronous `crypto.scrypt` (zero native build dependencies).
- Parameters: `N=16384`, `r=8`, `p=1`, `saltBytes=16` (`crypto.randomBytes`), `keyLength=64`, `maxmem=64 MiB`.
- Self-describing versioned format:
  `scrypt$v1$<N>$<r>$<p>$<saltBase64url>$<derivedKeyBase64url>`
- Verification validates format, version, algorithm, bounded numeric parameters (power-of-two `N`), salt length (`>=16`), and key length (`64`), then compares with `crypto.timingSafeEqual`.
- Returns `false` safely on malformed or unsupported hashes; never logs passwords, salts, hashes, or derived keys.

## 2. Express Session Infrastructure (`backend/src/shared/session/`)
- Cookie name: `afyacare.sid` (`httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `secure` from `COOKIE_SECURE`).
- `resave: false`, `saveUninitialized: false`, `rolling: true`.
- Custom `PrismaSessionStore` reuses the existing Prisma `Session` model (`sessions` table) with `get`, `set`, `touch`, `destroy`, and `revokeUserSessions(userId)`.
- Fails closed on database errors with a generic `Session store operation failed.` error (no credentials or session contents leaked).
- No background cleanup worker is started in Phase 4A; periodic expired-row cleanup should be scheduled in Phase 4B+.

### Idle and Absolute Expiration
- **Idle timeout (30 minutes)** (`SESSION_IDLE_TIMEOUT_MINUTES`, default `30`):
  - The `afyacare.sid` cookie uses `maxAge = idleTimeoutMs` (30 minutes) with `rolling: true` so the browser drops the cookie after 30 minutes of inactivity and renews it on active requests.
  - Why the cookie uses the idle timeout: it enforces client-side idle expiration matching the clinic's shared-PC inactivity window. The cookie `maxAge` alone does **not** enforce absolute expiration.
- **Absolute lifetime (8 hours)** (`SESSION_ABSOLUTE_TIMEOUT_HOURS`, default `8`):
  - On initial session creation, `createdAtMs` and `absoluteExpiresAtMs` (`createdAtMs + absoluteTimeoutMs`) are persisted inside the server-side session payload (`data` JSON).
  - Neither `set()` nor `touch()` ever resets `createdAtMs` or extends `absoluteExpiresAtMs`.
  - Rolling cookies and repeated active requests **cannot** extend a session past `absoluteExpiresAtMs`.
- **Server-side enforcement**:
  - Effective MySQL `expiresAt` is always `min(now + idleTimeoutMs, absoluteExpiresAtMs)`.
  - On `get()`, sessions past either `expiresAt` or `absoluteExpiresAtMs` (or with malformed `data`) are rejected and deleted.
  - On `set()` and `touch()`, expired rows are deleted rather than resurrected.

## 3. CSRF Protection (`backend/src/shared/middleware/csrf.ts`)
- **Primary defense**: Session-bound **synchronizer token** (not a cookie/header double-submit equality check).
  - Token generated with `crypto.randomBytes(32).toString('base64url')`, bound to `req.session.csrfToken`, and validated from `X-CSRF-Token` using `crypto.timingSafeEqual`.
  - A missing `Origin` header **never** bypasses mandatory CSRF token validation.
- **Defense-in-depth**: Validates the `Origin` header against `allowedOrigins` whenever present.
- Safe HTTP methods (`GET`, `HEAD`, `OPTIONS`) pass through.
- Tokens must be kept in memory on the frontend (never in `localStorage`, `sessionStorage`, or URLs).

### Phase 4B Integration Boundary for Login CSRF
- `POST /api/v1/auth/login` runs **before** an authenticated session exists. It will rely on:
  - Strict JSON `Content-Type: application/json` enforcement (no form-encoded login).
  - Exact CORS `Origin` validation and `SameSite=Lax` cookie attributes.
  - Dedicated login rate limiting.
  - `req.session.regenerate()` immediately upon valid credentials, followed by `ensureSessionCsrfToken(req.session)`.
- All subsequent authenticated state-changing endpoints (`/auth/logout`, `/auth/change-password`, `/staff/*`) must pass `createCsrfMiddleware(env.allowedOrigins)`.

## 4. Environment & Proxy Trust (`backend/src/config/env.ts`)
- `SESSION_SECRET`: required in `production`, minimum 32 characters; never echoed in errors.
- `COOKIE_SECURE`: `"true"` or `"false"`, defaults to `true` in `production` and `false` otherwise.
- `TRUST_PROXY`: `"false"`/`"0"` (disabled) or explicit hop count `1`–`5`. Unrestricted `trust proxy: true` is rejected.
- `SESSION_IDLE_TIMEOUT_MINUTES` (default `30`) and `SESSION_ABSOLUTE_TIMEOUT_HOURS` (default `8`), validated so `absolute >= idle`.

## 5. Logging Redaction (`backend/src/config/logger.ts`)
Extends Pino redaction to cover `req.headers["x-csrf-token"]`, `*.currentPassword`, `*.newPassword`, `*.confirmPassword`, `*.hash`, `*.salt`, `*.derivedKey`, `*.sessionId`, and `*.csrfToken` in addition to existing redactions.
