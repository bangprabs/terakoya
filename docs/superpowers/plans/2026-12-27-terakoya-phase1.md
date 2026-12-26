# Terakoya Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Terakoya Phase 1 — a centralized, Flutter-ready REST API (`apps/api`), shared domain package (`packages/shared`), and responsive Bahasa Indonesia Web App (`apps/web`) covering local tutoring discovery, trust/verification, dual Group+Private scheduling, hybrid cashless+offline payments with sandbox webhooks, and parent child monitoring.

**Architecture:** API-first npm workspaces monorepo where `apps/api` (Express + TypeScript + Prisma/SQLite) owns 100% of business rules, RBAC, conflict prevention, payment webhook/ledger transactions, and local file storage behind a `StorageService` abstraction. `apps/web` (Next.js App Router + Tailwind CSS) is a pure API consumer via typed REST client with JWT refresh so Phase 2 Flutter mobile can plug directly into `/api/v1` without backend rewrites.

**Tech Stack:** Node.js v24, npm workspaces, TypeScript, Express 5, Prisma ORM (SQLite local, PostgreSQL-compatible schema), Zod, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `qrcode`, Next.js 15 (App Router), React 19, Tailwind CSS v3.4, `lucide-react`, Vitest, Supertest, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-27-terakoya-phase1-design.md`

## Global Constraints

- Workspace root: `C:\Users\NBN0L\.gemini\antigravity\scratch\terakoya` (Windows, Node v24.16.0, npm 11.13.0, Git; **no Docker**).
- Database: SQLite via Prisma ORM locally, keeping schema PostgreSQL-portable (standard Prisma types/relations, no SQLite-only raw SQL).
- API contract: all endpoints under `/api/v1`, JWT `Authorization: Bearer <accessToken>` + refresh token flow, standard response envelopes `{ success: true, data, meta? }` and `{ success: false, error: { code, message, details? } }`.
- 4 roles strictly enforced: `PARENT`, `PROVIDER_OWNER`, `TUTOR`, `PLATFORM_ADMIN` with tenant/ownership isolation on every mutating and private-read route.
- Zero business logic inside Next.js server components or route handlers; all domain state lives in `apps/api`.
- UI copy and realistic seed fixtures in natural **Bahasa Indonesia**; visual identity uses warm Terakoya palette (`#FAF7F2` Washi Cream, `#1B2A4A` Sumi Indigo, `#C84B31` Terracotta, `#2D6A4F` Matcha Green) and custom SVG roof+book logo mark.
- File uploads (verification credentials, facility photos, transfer proofs) go through `StorageService` (local disk in dev, max 5MB, allowlisted image/PDF MIME types).

## Review Focus

1. **Concurrent seat/slot booking race (`Task 5`):** Two simultaneous bookings for the last group seat or same private tutor slot must serialize transactionally so only one succeeds and the second fails with `409 CAPACITY_FULL` or `409 SCHEDULE_CONFLICT`.
2. **Duplicate or forged payment webhook replay (`Task 6`):** Replaying an identical `PAID` webhook event must be idempotent (single receipt, single provider ledger credit); an invalid HMAC signature must fail with `401 INVALID_SIGNATURE` and zero state change.
3. **Cross-tenant & cross-parent IDOR (`Task 2`, `Task 3`):** A parent accessing another parent's child/invoice, or a provider/tutor modifying another provider's classes/sessions/invoices, must be rejected with `403 FORBIDDEN`.
4. **Zombie seat/slot lock after invoice expiry (`Task 5`):** An `UNPAID` invoice past `expiresAt` must auto-transition to `EXPIRED` on lazy check so the next parent booking that exact seat/slot succeeds immediately without waiting for a periodic sweep.
5. **Unsafe or oversized file uploads (`Task 3`, `Task 6`):** Uploading disallowed MIME types (e.g., `text/html`, `.exe`) or files > 5MB for verification credentials or transfer proofs must return `400 INVALID_FILE` and write nothing to disk.

---

## File Structure

```text
terakoya/
├── package.json                                  # npm workspaces root + scripts
├── tsconfig.base.json                            # shared TS compiler options
├── .gitignore
├── packages/shared/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                              # re-exports
│       ├── enums.ts                              # roles, statuses, payment methods, levels
│       ├── schemas.ts                            # Zod DTO schemas shared by API & Web
│       └── format.ts                             # formatIdr, formatIndonesianDate, DAY_NAMES_ID
├── apps/api/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── .env.example
│   ├── prisma/
│   │   ├── schema.prisma                         # full normalized Terakoya schema
│   │   └── seed.ts                               # realistic Indonesian multi-role seed data
│   └── src/
│       ├── server.ts                             # HTTP bootstrap + periodic expiry sweep
│       ├── app.ts                                # Express app factory (testable via Supertest)
│       ├── config/env.ts                         # typed env parsing
│       ├── lib/
│       │   ├── prisma.ts                         # PrismaClient singleton
│       │   ├── response.ts                       # ok(), fail(), AppError
│       │   ├── jwt.ts                            # sign/verify access & refresh tokens
│       │   ├── storage.ts                        # StorageService + LocalDiskStorage + MIME guard
│       │   └── openapi.ts                        # OpenAPI 3.0 spec generator for /api/v1/openapi.json
│       ├── middleware/
│       │   ├── auth.ts                           # requireAuth, optionalAuth, requireRole
│       │   ├── validate.ts                       # Zod request body/query validator
│       │   └── error.ts                          # global Express error middleware
│       ├── modules/
│       │   ├── auth/                             # auth.routes.ts, auth.service.ts
│       │   ├── children/                         # children.routes.ts, children.service.ts
│       │   ├── providers/                        # providers.routes.ts, providers.service.ts, discovery.routes.ts
│       │   ├── admin/                            # admin.routes.ts, admin.service.ts
│       │   ├── programs/                         # programs.routes.ts, programs.service.ts
│       │   ├── scheduling/                       # scheduling.service.ts, availability.routes.ts
│       │   ├── bookings/                         # bookings.routes.ts, bookings.service.ts, expiry.service.ts
│       │   ├── payments/                         # adapter.ts, sandbox.adapter.ts, payments.service.ts, payments.routes.ts, ledger.service.ts
│       │   ├── sessions/                         # sessions.routes.ts, sessions.service.ts
│       │   ├── reviews/                          # reviews.routes.ts, reviews.service.ts
│       │   └── notifications/                    # notifications.routes.ts, notifications.service.ts
│       └── __tests__/                            # integration & unit test suites per task
└── apps/web/
    ├── package.json
    ├── tsconfig.json
    ├── next.config.ts
    ├── tailwind.config.ts
    ├── vitest.config.ts
    └── src/
        ├── lib/
        │   ├── api-client.ts                     # typed fetch wrapper with auto-refresh JWT
        │   ├── auth-context.tsx                  # client auth state + role helpers
        │   └── whatsapp.ts                       # buildWhatsAppShareUrl helper
        ├── components/
        │   ├── brand/TerakoyaLogo.tsx            # custom SVG roof+book brand mark
        │   ├── layout/AppShell.tsx               # mobile bottom-nav / desktop sidebar shell
        │   ├── ui/                               # reusable cards, badges, modals, toast, states
        │   ├── discovery/                        # ProviderCard, DiscoveryFilters, BookingModal
        │   ├── payment/                          # CheckoutPanel, SandboxSimulatorCard, ReceiptView
        │   ├── monitoring/                       # ChildTimeline, AttendanceStats, SessionReportModal
        │   └── workspace/                        # ProviderProgramForm, AvailabilityEditor, AdminQueues
        ├── app/
        │   ├── layout.tsx, globals.css, page.tsx
        │   ├── login/page.tsx, register/page.tsx
        │   ├── explore/page.tsx
        │   ├── p/[slug]/page.tsx                 # shareable public provider profile + OG metadata
        │   ├── invoices/[id]/page.tsx            # hybrid checkout + sandbox simulator + receipt
        │   ├── parent/                           # page.tsx, children/page.tsx, bookings/page.tsx, invoices/page.tsx
        │   ├── provider/                         # page.tsx, programs/page.tsx, tutors/page.tsx, enrollments/page.tsx, finance/page.tsx, profile/page.tsx
        │   ├── tutor/                            # page.tsx (today schedule + fast session report)
        │   └── admin/                            # page.tsx (verifications, payouts, refunds, settings, reviews)
        └── __tests__/                            # component tests
```

---

### Task 1: Monorepo Workspace, Shared Package, Prisma Schema & API Foundation

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/enums.ts`, `packages/shared/src/schemas.ts`, `packages/shared/src/format.ts`, `packages/shared/src/index.ts`
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/vitest.config.ts`, `apps/api/.env.example`, `apps/api/prisma/schema.prisma`
- Create: `apps/api/src/config/env.ts`, `apps/api/src/lib/prisma.ts`, `apps/api/src/lib/response.ts`, `apps/api/src/lib/storage.ts`, `apps/api/src/middleware/validate.ts`, `apps/api/src/middleware/error.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`
- Test: `apps/api/src/__tests__/health-and-shared.test.ts`

**Interfaces:**
- Consumes: none (foundation task)
- Produces:
  - `@terakoya/shared`: `UserRole`, `EducationLevel`, `ProgramType`, `VerificationStatus`, `EnrollmentStatus`, `InvoiceStatus`, `PaymentMethod`, `SessionStatus`, `AttendanceStatus`, `LedgerEntryType`, `PayoutStatus`, `formatIdr(amount: number): string`, `formatIndonesianDate(iso: string | Date): string`, `DAY_NAMES_ID`
  - `apps/api`: `createApp(deps?): Express`, `prisma: PrismaClient`, `ok(res, data, status?, meta?)`, `AppError(code, message, statusCode, details?)`, `StorageService` (`saveFile`, `deleteFile`, `ALLOWED_UPLOAD_MIMES`, `MAX_UPLOAD_BYTES = 5 * 1024 * 1024`), `validateBody(schema)`, `validateQuery(schema)`

- [ ] **Step 1: Initialize git repo and monorepo workspace config**
  Initialize git in `C:\Users\NBN0L\.gemini\antigravity\scratch\terakoya`, create root `package.json` with workspaces `["packages/*", "apps/*"]`, `tsconfig.base.json`, `.gitignore`, and install dependencies for `packages/shared` and `apps/api` (`express`, `cors`, `helmet`, `zod`, `@prisma/client`, `prisma`, `bcryptjs`, `jsonwebtoken`, `multer`, `qrcode`, `tsx`, `vitest`, `supertest`, `@types/*`).

- [ ] **Step 2: Write the failing test**
  Create `apps/api/src/__tests__/health-and-shared.test.ts` asserting:
  - `formatIdr(150000)` returns `"Rp 150.000"` (or exact `Intl.NumberFormat('id-ID')` output) and `formatIdr(0)` returns `"Gratis"` when `{ freeLabel: true }`.
  - `GET /api/v1/health` returns `200` with `{ success: true, data: { status: "ok", database: "connected" } }`.
  - `GET /api/v1/does-not-exist` returns `404` with `{ success: false, error: { code: "NOT_FOUND" } }`.
  - `StorageService.validateUpload({ mimetype: "text/html", size: 100 })` throws `AppError("INVALID_FILE", ..., 400)`.

- [ ] **Step 3: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/health-and-shared.test.ts`
  Expected: FAIL (modules not found / schema not generated).

- [ ] **Step 4: Implement `@terakoya/shared`, full `prisma/schema.prisma`, and `apps/api` core**
  - Author all domain enums, Zod primitives, and Indonesian formatters in `packages/shared`.
  - Author complete normalized `apps/api/prisma/schema.prisma` (SQLite datasource via `DATABASE_URL`, standard scalar types & relations portable to PostgreSQL) covering all 22 entities: `User`, `RefreshToken`, `Child`, `Provider`, `VerificationDocument`, `Tutor`, `TutorAvailability`, `TutorBlackoutDate`, `Subject`, `Program`, `ProgramScheduleRule`, `ProgramPackageOption`, `Enrollment`, `SlotReservation`, `ClassSession`, `SessionAttendanceReport`, `Invoice`, `PaymentWebhookEvent`, `Receipt`, `LedgerEntry`, `PayoutRequest`, `Review`, `Notification`, `PlatformSetting`.
  - Run `npx prisma db push` and `npx prisma generate` in `apps/api`.
  - Implement `env.ts`, `prisma.ts`, `response.ts`, `storage.ts`, `validate.ts`, `error.ts`, `app.ts` (`GET /api/v1/health` + 404 handler), and `server.ts`.

- [ ] **Step 5: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/health-and-shared.test.ts`
  Expected: PASS (all tests green).

- [ ] **Step 6: Commit**
  ```bash
  git add .
  git commit -m "chore: initialize Terakoya monorepo, shared package, Prisma schema, and API foundation"
  ```

---

### Task 2: Authentication (4 Roles), JWT Refresh Rotation & Multi-Child Management

**Files:**
- Create: `apps/api/src/lib/jwt.ts`
- Create: `apps/api/src/middleware/auth.ts`
- Create: `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/auth/auth.routes.ts`
- Create: `apps/api/src/modules/children/children.service.ts`, `apps/api/src/modules/children/children.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/auth` and `/api/v1/children`)
- Test: `apps/api/src/__tests__/auth-and-children.test.ts`

**Interfaces:**
- Consumes: `prisma`, `ok`, `AppError`, `validateBody`, `UserRole`, `EducationLevel`
- Produces:
  - `requireAuth`: populates `req.user = { id, email, role, providerId?, tutorId? }`
  - `optionalAuth`: attaches `req.user` if valid Bearer token provided
  - `requireRole(...roles: UserRole[])`: enforces role or throws `403 FORBIDDEN`
  - Endpoints:
    - `POST /api/v1/auth/register` (`PARENT` or `PROVIDER_OWNER`; self-registering as `PLATFORM_ADMIN` or `TUTOR` rejected `400`)
    - `POST /api/v1/auth/login`
    - `POST /api/v1/auth/refresh` (rotates refresh token, revokes old one)
    - `POST /api/v1/auth/logout`
    - `GET /api/v1/auth/me`
    - `GET/POST /api/v1/children`, `PATCH/DELETE /api/v1/children/:id` (scoped to `req.user.id`)

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/auth-and-children.test.ts` testing:
  - `PARENT` registration + login returns `{ accessToken, refreshToken, user }`; `GET /api/v1/auth/me` succeeds with Bearer token.
  - `PROVIDER_OWNER` registration auto-creates a draft `Provider` and internal solo `Tutor` record (`isOwnerTutor: true`) linked to the owner.
  - Self-registration with `role: "PLATFORM_ADMIN"` is rejected with `400`.
  - `POST /api/v1/auth/refresh` rotates tokens and rejects reuse of the rotated refresh token with `401`.
  - Parent creates 2 children, lists own children, updates one, and deletes one without active enrollments.
  - **Review Focus #3 (IDOR):** Parent B attempting `PATCH /api/v1/children/:parentAChildId` or `DELETE` receives `403 FORBIDDEN`; a `PROVIDER_OWNER` hitting `/api/v1/children` receives `403 FORBIDDEN`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/auth-and-children.test.ts`
  Expected: FAIL (`404 NOT_FOUND`).

- [ ] **Step 3: Implement JWT utils, auth middleware, auth module, and children module**
  - Access token 30m TTL, refresh token 14d TTL stored hashed in `RefreshToken` table with `revokedAt`.
  - On `PROVIDER_OWNER` registration, create `User`, draft `Provider` (unique slug generated from name + random suffix), and linked `Tutor` in one Prisma transaction.
  - Enforce ownership on all child endpoints; prevent deleting a child that has `ACTIVE` or `PENDING_PAYMENT` enrollments (`409 CHILD_HAS_ACTIVE_ENROLLMENTS`).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/auth-and-children.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src
  git commit -m "feat(api): add 4-role JWT auth with refresh rotation and multi-child management"
  ```

---

### Task 3: Provider Profiles, Tutor Team, Verification, Admin Config & Public Discovery API

**Files:**
- Create: `apps/api/src/modules/providers/providers.service.ts`, `apps/api/src/modules/providers/providers.routes.ts`, `apps/api/src/modules/providers/discovery.routes.ts`
- Create: `apps/api/src/modules/admin/admin.service.ts`, `apps/api/src/modules/admin/admin.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/provider`, `/api/v1/discovery`, `/api/v1/public`, `/api/v1/admin`, `/api/v1/subjects`, and static `/uploads`)
- Test: `apps/api/src/__tests__/providers-discovery-admin.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `optionalAuth`, `requireRole`, `StorageService`, `prisma`
- Produces:
  - Provider Owner routes: `GET/PATCH /api/v1/provider/profile`, `POST /api/v1/provider/photos`, `POST /api/v1/provider/verification-documents` (multipart upload -> moves status to `PENDING_VERIFICATION`), `GET/POST /api/v1/provider/tutors`, `PATCH /api/v1/provider/tutors/:tutorId`
  - Public Discovery routes: `GET /api/v1/subjects`, `GET /api/v1/discovery/providers` (query: `q`, `city`, `district`, `subjectId`, `level`, `type`, `minPrice`, `maxPrice`, `verifiedOnly`, `sort`, `page`, `limit`), `GET /api/v1/public/providers/:slug`
  - Admin routes: `GET /api/v1/admin/verifications`, `POST /api/v1/admin/verifications/:providerId/decision` (`APPROVE` | `REJECT` with `reason`), `GET/POST/PATCH /api/v1/admin/subjects`, `GET/PATCH /api/v1/admin/settings` (`platformFeePercent`, `invoiceExpiryHours`)

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/providers-discovery-admin.test.ts` testing:
  - Provider updates profile (name, slug, city, district, address, bio, educationBackground, bank info, `isPublished: true`) and is immediately searchable with `verificationStatus: "UNVERIFIED"`.
  - Provider uploads PNG credential doc -> status becomes `PENDING_VERIFICATION`; Admin approves -> `VERIFIED` with `verifiedAt` and notification created; Admin reject sets `REJECTED` + `rejectionReason`.
  - Provider Owner adds a new `TUTOR` account (returns tutor + login works for that tutor) and can deactivate them.
  - **Review Focus #3 (IDOR):** Provider Owner B cannot update Provider A's tutor (`403 FORBIDDEN`); a `TUTOR` cannot edit provider bank details or profile (`403 FORBIDDEN`).
  - **Review Focus #5 (Unsafe upload):** Uploading an `.html` file (`text/html`) or >5MB buffer to `/api/v1/provider/verification-documents` returns `400 INVALID_FILE` and writes no file to disk.
  - Discovery filters by `city`, `district`, `verifiedOnly=true`, `q`, and default sort ranks `VERIFIED` providers ahead of `UNVERIFIED`; `GET /api/v1/public/providers/:slug` returns full public showcase without leaking private bank/internal fields.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/providers-discovery-admin.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement provider, discovery, and admin modules**
  - Enforce slug uniqueness (`409 SLUG_TAKEN`), MIME & size checks via Multer memory buffer + `StorageService.saveFile`.
  - Create default `PlatformSetting` (`platformFeePercent: 5`, `invoiceExpiryHours: 24`) via `getPlatformSettings()` helper so downstream modules always read consistent settings.
  - Public provider endpoint returns sanitized fields (never exposing private owner email/admin notes; bank account only shown on `MANUAL_TRANSFER` invoice checkout).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/providers-discovery-admin.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src
  git commit -m "feat(api): add provider profiles, tutor management, verification, admin config, and discovery"
  ```

---

### Task 4: Programs (Group & Private Tiers), Tutor Availability & Conflict Engine

**Files:**
- Create: `apps/api/src/modules/scheduling/scheduling.service.ts`, `apps/api/src/modules/scheduling/availability.routes.ts`
- Create: `apps/api/src/modules/programs/programs.service.ts`, `apps/api/src/modules/programs/programs.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/provider/programs`, `/api/v1/tutors/availability`, `/api/v1/public/programs`)
- Test: `apps/api/src/__tests__/programs-and-scheduling.test.ts`

**Interfaces:**
- Consumes: `prisma`, `requireAuth`, `requireRole`, `ProgramType`, `EducationLevel`
- Produces:
  - `schedulingService`:
    - `assertNoTutorRuleConflict(tx, tutorId, rules, excludeProgramId?)`
    - `assertNoTutorSlotConflict(tx, tutorId, intervals: { startAt: Date; endAt: Date }[], excludeSessionId?)`
    - `assertNoChildConflict(tx, childId, intervals: { startAt: Date; endAt: Date }[], excludeSessionId?)`
    - `ensureRollingGroupSessions(tx, programId, horizonWeeks = 8)`
    - `getAvailablePrivateSlots(programId, fromDate, toDate)`
    - `computeRecurringPrivateIntervals(tx, tutorId, startAt, durationMinutes, sessionCount)` (skips `TutorBlackoutDate` by advancing 1 week per blackout date and asserts conflict-free slots)
  - Endpoints:
    - `GET/POST /api/v1/provider/programs`, `PATCH/DELETE /api/v1/provider/programs/:id`
    - `GET/PUT /api/v1/tutors/:tutorId/availability`, `POST/DELETE /api/v1/tutors/:tutorId/blackouts`
    - `GET /api/v1/public/programs/:id/sessions` (upcoming group sessions with live `remainingSeats`)
    - `GET /api/v1/public/programs/:id/private-slots` (dynamic available 1-on-1 slots)

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/programs-and-scheduling.test.ts` testing:
  - Creating a `GROUP` program with Mon & Thu 15:30–17:00 generates 8 weeks of rolling `ClassSession`s automatically.
  - Creating a second `GROUP` program for the same tutor overlapping Mon 16:00–17:30 is rejected with `409 SCHEDULE_CONFLICT`.
  - Creating a `PRIVATE` program with 3 package tiers (`1x`, `4x`, `8x`) succeeds and exposes all tiers.
  - Setting tutor weekly availability (Mon–Fri 14:00–19:00) + adding a `TutorBlackoutDate` excludes group class hours and blackout dates from `GET /api/v1/public/programs/:id/private-slots`.
  - `computeRecurringPrivateIntervals` for a 4-session weekly package skips a blackout date on week 2 and returns 4 valid non-blackout weekly slots.
  - `assertNoChildConflict` rejects overlapping intervals for the same child with `409 CHILD_SCHEDULE_CONFLICT`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/programs-and-scheduling.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `scheduling.service.ts`, `availability.routes.ts`, and `programs` module**
  - Represent weekly schedule rules with `dayOfWeek` (`0..6`, Sunday=0) and minutes-from-midnight (`startMinute`, `endMinute`) for unambiguous overlap math without timezone drift.
  - Store `ClassSession` and `SlotReservation` timestamps in UTC (`DateTime`) with Asia/Jakarta (+07:00) helper conversion for consistent Indonesian schedule rendering.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/programs-and-scheduling.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src
  git commit -m "feat(api): add group/private programs, tutor availability, and anti-conflict scheduling engine"
  ```

---

### Task 5: Booking, Rolling Enrollment, Trial Accounting & Lazy Expiry Engine

**Files:**
- Create: `apps/api/src/modules/bookings/expiry.service.ts`
- Create: `apps/api/src/modules/bookings/bookings.service.ts`, `apps/api/src/modules/bookings/bookings.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/bookings` and `/api/v1/enrollments`), `apps/api/src/server.ts` (register 5-minute periodic expiry sweep)
- Test: `apps/api/src/__tests__/bookings-and-expiry.test.ts`

**Interfaces:**
- Consumes: `schedulingService`, `getPlatformSettings`, `prisma`, `requireAuth`, `requireRole`
- Produces:
  - `releaseExpiredInvoices(tx?)`: transitions expired `UNPAID`/`AWAITING_VERIFICATION` invoices to `EXPIRED`, linked `Enrollment` to `EXPIRED`, and deletes/releases `SlotReservation`s.
  - Endpoints:
    - `POST /api/v1/bookings/group` (`{ childId, programId, startSessionId?, isTrial?: boolean }`)
    - `POST /api/v1/bookings/private` (`{ childId, programId, packageOptionId?, isTrial?: boolean, startAt }`)
    - `POST /api/v1/enrollments/:id/renew` (parent 1-click renewal or post-trial upgrade to full package)
    - `POST /api/v1/enrollments/:id/cancel` (parent before payment, or provider with reason)
    - `GET /api/v1/enrollments` (scoped by role: parent's children, provider's programs)

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/bookings-and-expiry.test.ts` testing:
  - Rolling group enrollment creates `PENDING_PAYMENT` enrollment + `UNPAID` invoice expiring in 24h and decrements `remainingSeats` for sessions in that child's N-session window.
  - Group trial (`trialPrice = 0`) skips payment -> immediately `ACTIVE`, only occupies 1 seat on the chosen single trial session date (does NOT reduce seats on later dates), and rejects a second trial for the same `(childId, programId)` with `409 TRIAL_ALREADY_USED`.
  - Paid private 4x package booking atomically creates 4 `SlotReservation` rows + `UNPAID` invoice; another parent booking any of those 4 slots gets `409 SCHEDULE_CONFLICT`.
  - **Review Focus #1 (Concurrency race):** Firing two `Promise.all` booking requests simultaneously for the last 1 seat of a `maxStudents = 1` group class (and similarly for the same private slot) results in exactly one `201` and one `409`.
  - **Review Focus #4 (Zombie expiry):** Backdating an `UNPAID` invoice's `expiresAt` into the past and immediately booking the same seat/slot triggers lazy expiry (`EXPIRED`) and allows the new booking to succeed (`201`).
  - Post-trial full-package upgrade creates a full `GROUP` or `PRIVATE` enrollment cleanly.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/bookings-and-expiry.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `expiry.service.ts` and `bookings` module**
  - Execute capacity & conflict verification + seat/slot lock creation inside serialized Prisma interactive transactions (with SQLite write-lock retry helper on `P2034` / busy errors so concurrent requests serialize cleanly).
  - Run `releaseExpiredInvoices(tx)` at the start of every booking and availability check.
  - Validate child belongs to `req.user.id` (`403 FORBIDDEN` otherwise).

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/bookings-and-expiry.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src
  git commit -m "feat(api): add rolling group & private bookings, trial accounting, and lazy invoice expiry"
  ```

---

### Task 6: Hybrid Payment Engine, Sandbox Webhook Simulator, Ledger, Payouts & Refunds

**Files:**
- Create: `apps/api/src/modules/payments/adapter.ts`
- Create: `apps/api/src/modules/payments/sandbox.adapter.ts`
- Create: `apps/api/src/modules/payments/ledger.service.ts`
- Create: `apps/api/src/modules/payments/payments.service.ts`, `apps/api/src/modules/payments/payments.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/invoices`, `/api/v1/webhooks/payments`, `/api/v1/provider/finance`, `/api/v1/admin/payouts`, `/api/v1/admin/invoices`)
- Test: `apps/api/src/__tests__/payments-ledger-payouts.test.ts`

**Interfaces:**
- Consumes: `prisma`, `releaseExpiredInvoices`, `StorageService`, `getPlatformSettings`, `requireAuth`, `requireRole`
- Produces:
  - `PaymentGatewayAdapter`: `createCharge(invoice, method)`, `getStatus(externalRef)`, `refund(externalRef, amount, reason)`, `verifyWebhookSignature(rawBody, signature)`
  - `SandboxPaymentAdapter`: generates VA numbers (`8808...`), QRIS SVG data URL (`qrcode`), e-wallet checkout code, HMAC-SHA256 webhook signer/verifier, and sandbox refund.
  - Endpoints:
    - `GET /api/v1/invoices`, `GET /api/v1/invoices/:id` (includes receipt when `PAID` + provider bank details when `MANUAL_TRANSFER`)
    - `POST /api/v1/invoices/:id/pay` (selects any of 9 online methods OR `CASH_ON_SITE` OR multipart `MANUAL_TRANSFER` with proof image)
    - `POST /api/v1/invoices/:id/sandbox-simulate` (`{ outcome: "PAID" | "FAILED" | "EXPIRED" }`, active only when `PAYMENT_GATEWAY=sandbox` — signs and dispatches to the real webhook processor)
    - `POST /api/v1/webhooks/payments/:provider` (raw-body HMAC verified + `externalEventId` idempotent)
    - `POST /api/v1/provider/invoices/:id/verify-manual` (`{ decision: "APPROVE" | "REJECT", reason? }`)
    - `POST /api/v1/provider/invoices/:id/confirm-cash`
    - `GET /api/v1/provider/finance/summary` (`availableBalance`, `pendingPayout`, `totalOnlineRevenue`, `totalOfflineRevenue`, `ledgerEntries`, `payoutRequests`)
    - `POST /api/v1/provider/finance/payouts` (strictly requires `provider.verificationStatus === "VERIFIED"` and `amount <= availableBalance` and `availableBalance > 0`)
    - `GET /api/v1/admin/payouts`, `POST /api/v1/admin/payouts/:id/decision` (`COMPLETED` + `transferReference`, or `REJECTED` + `reason`)
    - `POST /api/v1/admin/invoices/:id/refund` (`{ reason }` — full online refund when `consumedSessions === 0`)

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/payments-ledger-payouts.test.ts` testing:
  - Online VA/QRIS checkout returns VA number / QRIS SVG; sandbox `PAID` simulation settles invoice, activates enrollment, materializes `ClassSession`s for private slots, issues `Receipt` matching `TRK-RCP-\d{8}-\d{4}`, and credits `95%` (`NET_PROVIDER_CREDIT`) + `5%` (`PLATFORM_FEE`) in ledger.
  - **Review Focus #2 (Webhook security & idempotency):** Replaying the same signed `PAID` webhook event twice returns `200` idempotently without creating a second receipt or doubling `availableBalance`; calling webhook with an invalid signature returns `401 INVALID_SIGNATURE` and leaves invoice `UNPAID`.
  - `MANUAL_TRANSFER` upload moves invoice to `AWAITING_VERIFICATION` with 48h verification deadline; **Review Focus #5:** uploading `.html` proof fails `400 INVALID_FILE`; provider `REJECT` returns invoice to `UNPAID` with a fresh `+24h` `expiresAt`; provider `APPROVE` settles invoice with `0%` platform fee.
  - `CASH_ON_SITE` sets `expiresAt` to first booked session start (max 7d) and provider `confirm-cash` settles it with digital receipt.
  - `UNVERIFIED` provider accepts online payment successfully (balance increases), then `POST /api/v1/provider/finance/payouts` returns `403 PROVIDER_NOT_VERIFIED`. After Admin verifies provider, payout succeeds, moves funds to `pendingPayout`, and Admin `COMPLETED` records `transferReference` (while `REJECTED` restores `availableBalance`).
  - Admin full online `refund` (when `consumedSessions === 0`) invokes `adapter.refund()`, reverses both 95% provider credit and 5% fee, cancels enrollment, releases private slots, and blocks payout if `availableBalance < 0` until recouped; refunding after `consumedSessions > 0` returns `409 REFUND_NOT_ELIGIBLE`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/payments-ledger-payouts.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement payment adapter, sandbox simulator, webhook processor, ledger, payouts, and refunds**
  - Preserve raw request body on `/api/v1/webhooks/payments/*` for strict HMAC-SHA256 verification.
  - Run settlement and refund mutations inside atomic Prisma transactions with unique `PaymentWebhookEvent.externalEventId`.
  - Compute `availableBalance` & `pendingPayout` deterministically from `LedgerEntry` + `PayoutRequest` sums so ledger is always the single source of truth.

- [ ] **Step 4: Run test to verify it passes**
  Run: `npm --workspace apps/api run test -- src/__tests__/payments-ledger-payouts.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api/src
  git commit -m "feat(api): add hybrid payment engine, sandbox webhooks, ledger, payouts, and refunds"
  ```

---

### Task 7: Parent Monitoring, Fast Tutor Reporting, Rescheduling, Reviews, Notifications & Seed Data

**Files:**
- Create: `apps/api/src/modules/notifications/notifications.service.ts`, `apps/api/src/modules/notifications/notifications.routes.ts`
- Create: `apps/api/src/modules/sessions/sessions.service.ts`, `apps/api/src/modules/sessions/sessions.routes.ts`
- Create: `apps/api/src/modules/reviews/reviews.service.ts`, `apps/api/src/modules/reviews/reviews.routes.ts`
- Create: `apps/api/src/lib/openapi.ts`
- Create: `apps/api/prisma/seed.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/v1/sessions`, `/api/v1/children/:id/monitoring`, `/api/v1/providers/:id/reviews`, `/api/v1/notifications`, `/api/v1/openapi.json`)
- Modify: `apps/api/src/modules/payments/payments.service.ts` & `apps/api/src/modules/admin/admin.service.ts` (emit notifications on key events)
- Test: `apps/api/src/__tests__/monitoring-reviews-notifications.test.ts`

**Interfaces:**
- Consumes: `prisma`, `schedulingService`, `requireAuth`, `requireRole`
- Produces:
  - `notifyUser(tx, { userId, type, title, body, link? })`
  - Endpoints:
    - `GET /api/v1/tutor/sessions` (daily/weekly schedule for logged-in tutor/owner)
    - `POST /api/v1/sessions/:id/report` (`{ topicSummary, classNotes?, reports: [{ childId, enrollmentId, attendance, comprehensionScore, homework?, parentNote? }] }`)
    - `POST /api/v1/sessions/:id/cancel` (`{ reason }` — preserves student quota, extends group horizon / flags private makeup)
    - `POST /api/v1/sessions/:id/reschedule` (`{ newStartAt, reason? }` — private parent H-12h rule; group non-blocking conflict warning + auto-`EXCUSED` for conflicted child)
    - `GET /api/v1/children/:id/monitoring` (`upcomingSessions`, `stats: { attendanceRate, completedSessions, avgComprehension, bySubject }`, `timeline`)
    - `GET/POST /api/v1/providers/:providerId/reviews`, `PATCH /api/v1/admin/reviews/:id/moderate`
    - `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all`
    - `GET /api/v1/openapi.json`

- [ ] **Step 1: Write the failing tests**
  Create `apps/api/src/__tests__/monitoring-reviews-notifications.test.ts` testing:
  - Tutor submits session report -> session transitions to `COMPLETED`, `Enrollment.consumedSessions` increments (and becomes `COMPLETED` when reaching `totalSessions`), parent's `GET /api/v1/children/:id/monitoring` displays the new timeline entry & updated stats, and parent receives an unread notification.
  - Tutor cancelling a session (`CANCELLED`) does NOT increment `consumedSessions` and notifies affected parents.
  - Rescheduling a `PRIVATE` session by parent <12 hours before start returns `400 RESCHEDULE_CUTOFF_PASSED`; >12 hours succeeds if tutor slot is free.
  - Rescheduling a `GROUP` session onto a time where one enrolled child has another class succeeds with `warnings` containing that child, marks that child `EXCUSED` (not consuming quota), and notifies that child's parent.
  - Parent with `ACTIVE`/`COMPLETED` enrollment can post and update a 1–5 review (updating provider `avgRating` & `reviewCount`); parent with no enrollment receives `403 VERIFIED_ENROLLMENT_REQUIRED`; Admin hiding a review removes it from public display and recalculates rating.
  - `GET /api/v1/openapi.json` returns valid OpenAPI 3.0 JSON listing core paths.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/api run test -- src/__tests__/monitoring-reviews-notifications.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement notifications, sessions/monitoring, reviews, OpenAPI endpoint, and `prisma/seed.ts`**
  - Wire `notifyUser` across verification decisions, invoice payment/rejection, payout decisions, session reports, and session cancel/reschedule.
  - Author `apps/api/prisma/seed.ts` with idempotent realistic Indonesian fixtures (1 Admin `admin@terakoya.id`, 3 Providers across Sleman/Bandung/Bekasi: verified solo S.Pd Math/Calistung tutor, verified multi-tutor English course, unverified new general Bimbel awaiting Admin review; 2 Parents with 3 children; active group + private enrollments, paid & pending invoices, completed sessions with rich Indonesian progress notes, and verified reviews; all demo passwords documented in seed output).

- [ ] **Step 4: Run full API test suite & verify seed script**
  Run: `npm --workspace apps/api run test` and `npm --workspace apps/api run seed`
  Expected: All API test suites PASS and seed completes idempotently with zero errors.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/api
  git commit -m "feat(api): add parent monitoring, tutor session reports, rescheduling, reviews, OpenAPI, and seed"
  ```

---

### Task 8: Web App Foundation, Terakoya Visual Identity, Discovery & Public Shareable Provider Page

**Files:**
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/tailwind.config.ts`, `apps/web/postcss.config.mjs`, `apps/web/vitest.config.ts`
- Create: `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/page.tsx`
- Create: `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/auth-context.tsx`, `apps/web/src/lib/whatsapp.ts`
- Create: `apps/web/src/components/brand/TerakoyaLogo.tsx`, `apps/web/src/components/layout/AppShell.tsx`, `apps/web/src/components/ui/index.tsx`
- Create: `apps/web/src/components/discovery/ProviderCard.tsx`, `apps/web/src/components/discovery/DiscoveryFilters.tsx`
- Create: `apps/web/src/app/login/page.tsx`, `apps/web/src/app/register/page.tsx`, `apps/web/src/app/explore/page.tsx`, `apps/web/src/app/p/[slug]/page.tsx`
- Test: `apps/web/src/__tests__/discovery-and-brand.test.tsx`

**Interfaces:**
- Consumes: `apps/api` `/api/v1/auth/*`, `/api/v1/discovery/providers`, `/api/v1/public/providers/:slug`, `/api/v1/subjects`; `@terakoya/shared`
- Produces:
  - `apiClient` (`get`, `post`, `patch`, `put`, `del`, `upload`, automatic `401` refresh retry)
  - `useAuth()` (`user`, `login`, `register`, `logout`, `isLoading`)
  - `TerakoyaLogo` (custom SVG Japanese roof + open book mark)
  - `AppShell` (responsive header + mobile bottom-nav for Parent/Tutor + sidebar workspace for Provider/Admin)
  - `buildWhatsAppShareUrl(providerName, slug, origin)`

- [ ] **Step 1: Scaffold `apps/web` workspace & install dependencies**
  Create `apps/web/package.json` (`next`, `react`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `lucide-react`, `@terakoya/shared`, `vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`), configure `tailwind.config.ts` with Terakoya tokens (`washi`, `sumi`, `terracotta`, `matcha`), and run `npm install` at root.

- [ ] **Step 2: Write the failing tests**
  Create `apps/web/src/__tests__/discovery-and-brand.test.tsx` asserting:
  - `TerakoyaLogo` renders accessible SVG brand mark and `"Terakoya"` text.
  - `buildWhatsAppShareUrl("Les Ibu Sari", "les-ibu-sari", "https://terakoya.id")` generates a valid `https://wa.me/?text=...` URL containing the encoded share message and `/p/les-ibu-sari`.
  - `ProviderCard` renders `"Terverifikasi"` badge for `VERIFIED` providers, `"Belum Terverifikasi"` indicator for `UNVERIFIED`, formatted IDR starting price, and district/city label.

- [ ] **Step 3: Run test to verify it fails**
  Run: `npm --workspace apps/web run test -- src/__tests__/discovery-and-brand.test.tsx`
  Expected: FAIL.

- [ ] **Step 4: Implement Terakoya visual foundation, auth pages, landing, `/explore`, and `/p/[slug]`**
  - Apply `antislop` UI, copywriting, mobile layout, and accessibility standards: crisp contrast, warm Bahasa Indonesia copy, zero generic SaaS jargon, 44px minimum tap targets on mobile, clean loading/empty/error states.
  - `/login` includes a subtle collapsible "Akun Demo Cepat" helper for the seeded Parent, Provider Owner, Tutor, and Admin accounts so the user can test every role in 1 click.
  - `/p/[slug]` renders full public showcase with OpenGraph metadata, facility photos, live group seat availability, private package tiers, verified reviews, **Bagikan ke WhatsApp** button, and booking CTA.

- [ ] **Step 5: Run tests and verify Next.js build**
  Run: `npm --workspace apps/web run test -- src/__tests__/discovery-and-brand.test.tsx` and `npm --workspace apps/web run build`
  Expected: PASS and clean build with zero TypeScript errors.

- [ ] **Step 6: Commit**
  ```bash
  git add apps/web package.json package-lock.json
  git commit -m "feat(web): add Terakoya visual system, auth pages, discovery, and shareable provider profile"
  ```

---

### Task 9: Web App — Parent Portal (Booking, Hybrid Checkout + Sandbox Simulator & Child Monitoring)

**Files:**
- Create: `apps/web/src/components/discovery/BookingModal.tsx`
- Create: `apps/web/src/components/payment/CheckoutPanel.tsx`, `apps/web/src/components/payment/SandboxSimulatorCard.tsx`, `apps/web/src/components/payment/ReceiptView.tsx`
- Create: `apps/web/src/components/monitoring/ChildTimeline.tsx`, `apps/web/src/components/monitoring/AttendanceStats.tsx`
- Create: `apps/web/src/app/invoices/[id]/page.tsx`
- Create: `apps/web/src/app/parent/page.tsx`, `apps/web/src/app/parent/children/page.tsx`, `apps/web/src/app/parent/bookings/page.tsx`, `apps/web/src/app/parent/invoices/page.tsx`
- Modify: `apps/web/src/app/p/[slug]/page.tsx` (wire `BookingModal` to class & trial CTAs)
- Test: `apps/web/src/__tests__/parent-checkout-monitoring.test.tsx`

**Interfaces:**
- Consumes: `apiClient`, `useAuth`, `AppShell`; API `/bookings/*`, `/enrollments/*`, `/invoices/*`, `/children/*`, `/reviews`, `/notifications`
- Produces: Complete Parent end-to-end UX from discovery -> booking -> hybrid checkout/receipt -> child monitoring timeline & review submission.

- [ ] **Step 1: Write the failing tests**
  Create `apps/web/src/__tests__/parent-checkout-monitoring.test.tsx` asserting:
  - `SandboxSimulatorCard` renders the three sandbox buttons (`Simulasikan Bayar Berhasil`, `Simulasikan Gagal`, `Simulasikan Kedaluwarsa`) and invokes `onSimulate("PAID")` on click.
  - `ReceiptView` renders receipt number `TRK-RCP-...`, formatted IDR amount, payment method label, and print button.
  - `ChildTimeline` renders attendance badge (`Hadir` / `Izin` / `Alpha`), session topic, comprehension stars (`4/5`), homework text, and teacher note for parent.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/web run test -- src/__tests__/parent-checkout-monitoring.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement BookingModal, Hybrid Checkout + Sandbox Simulator + Receipt, and Parent Portal pages**
  - `BookingModal`: supports selecting child (or inline quick-add child), choosing Group full rolling package vs Group 1-session trial (picking specific upcoming session date) vs Private package tier (1x/4x/8x + picking weekly available slot).
  - `/invoices/[id]`: clean 4-rail selector (Virtual Account bank picker, QRIS visual SVG, E-Wallet picker, Transfer Manual with proof uploader, Bayar Tunai di Tempat), countdown timer, Sandbox Simulator card when online charge is pending, and printable `ReceiptView` when `PAID`.
  - `/parent`: child switcher, upcoming classes (with H-12h private reschedule action), attendance & comprehension summary cards, filterable `ChildTimeline`, 1-click post-trial upgrade / package renewal, verified review form, and notification dropdown.

- [ ] **Step 4: Run tests and verify Next.js build**
  Run: `npm --workspace apps/web run test` and `npm --workspace apps/web run build`
  Expected: PASS and clean build.

- [ ] **Step 5: Commit**
  ```bash
  git add apps/web/src
  git commit -m "feat(web): add parent booking flow, hybrid checkout with sandbox simulator, and child monitoring portal"
  ```

---

### Task 10: Web App — Provider Owner, Tutor & Platform Admin Workspaces + End-to-End Verification

**Files:**
- Create: `apps/web/src/components/workspace/ProviderProgramForm.tsx`, `apps/web/src/components/workspace/AvailabilityEditor.tsx`, `apps/web/src/components/monitoring/SessionReportModal.tsx`
- Create: `apps/web/src/app/provider/page.tsx`, `apps/web/src/app/provider/profile/page.tsx`, `apps/web/src/app/provider/programs/page.tsx`, `apps/web/src/app/provider/tutors/page.tsx`, `apps/web/src/app/provider/enrollments/page.tsx`, `apps/web/src/app/provider/finance/page.tsx`
- Create: `apps/web/src/app/tutor/page.tsx`
- Create: `apps/web/src/app/admin/page.tsx`
- Test: `apps/web/src/__tests__/workspaces.test.tsx`

**Interfaces:**
- Consumes: `apiClient`, `useAuth`, `AppShell`; API `/provider/*`, `/tutor/*`, `/sessions/*`, `/admin/*`
- Produces: Complete Provider Owner, Tutor, and Platform Admin workspaces + verified end-to-end running stack.

- [ ] **Step 1: Write the failing tests**
  Create `apps/web/src/__tests__/workspaces.test.tsx` asserting:
  - `SessionReportModal` lets tutor fill topic summary, select attendance status per student, set comprehension score 1–5, add parent note, and submits the exact payload expected by `POST /api/v1/sessions/:id/report`.
  - Provider finance payout section disables the payout submit button and shows `"Verifikasi akun terlebih dahulu untuk menarik dana"` when `verificationStatus !== "VERIFIED"`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npm --workspace apps/web run test -- src/__tests__/workspaces.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement Provider Owner, Tutor, and Admin workspaces**
  - **Provider Owner (`/provider/*`):** KPI overview + WA share card, profile & verification document upload (with live status badge), Group/Private program builder + Tutor availability & blackout editor, Tutor team invite/toggle, enrollment & manual/cash verification queue (view proof image, approve/reject with reason, confirm cash), finance ledger (`availableBalance`, `pendingPayout`, online vs offline breakdown) + payout request (locked until `VERIFIED`).
  - **Tutor (`/tutor`):** mobile-first daily/weekly schedule, <60s `SessionReportModal`, cancel & reschedule dialogs displaying group non-blocking conflict warnings.
  - **Platform Admin (`/admin`):** tabbed workspace for Verifications (view uploaded credential doc, approve/reject), Payouts (mark completed with transfer ref / reject), Online Refunds (execute full refund on eligible invoices), Subject Catalog & Platform Settings (fee %, expiry hours), and Review Moderation.

- [ ] **Step 4: Run full verification suite across API & Web + live smoke test**
  - Run `npm --workspace apps/api run test` (all backend tests pass)
  - Run `npm --workspace apps/web run test` (all frontend tests pass)
  - Run `npm --workspace apps/web run build` and `npm --workspace apps/api run build` (clean TypeScript + Next.js production builds)
  - Start `apps/api` and `apps/web` locally against the seeded SQLite database and verify live end-to-end flows across all 4 roles (discovery -> `/p/[slug]` -> booking -> sandbox VA/QRIS webhook -> receipt -> tutor session report -> parent timeline -> admin verification & payout).

- [ ] **Step 5: Commit**
  ```bash
  git add apps/web/src
  git commit -m "feat(web): add provider owner, tutor, and platform admin workspaces"
  ```
