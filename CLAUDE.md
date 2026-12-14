# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands
- Dev server: `npm run dev`
- Build: `npm run build` (runs `prisma generate && prisma migrate deploy && next build`). This is the former Vercel build: it applies migrations to whatever database `DATABASE_URL` points to.
- Start: `npm run start`
- Lint: `npm run lint`
- Tests: `npm test` (Vitest, single run) / `npm run test:watch` (watch mode)
- Coolify (production): `npm run coolify-build` (`prisma generate && next build`) and `npm run coolify-start` (`prisma migrate deploy && next start`). Migrations run when the container starts, not at build time, because the build container may not be able to reach the database.

## Tests & TDD
- **TDD is mandatory for all business logic** (server actions, `lib/` helpers, API routes): write a failing test first, watch it fail, write the minimal code to make it pass, then refactor (red → green → refactor).
- Exempt from TDD: JSX/styling, French copy, static pages, configuration.
- Runner: Vitest, `environment: "node"` (see [vitest.config.ts](vitest.config.ts)). Tests are colocated with the code they test (`actions/add-item.test.ts` next to `actions/add-item.ts`).
- Never hit a real database in tests. Mock at module boundaries with `vi.mock`: `@/lib/prisma`, `@/lib/rate-limit` and `@/lib/auth` have shared mocks in [lib/__mocks__/](lib/__mocks__/); `next/cache` and `next/headers` are mocked inline per test file.
- `mockReset: true` + `restoreMocks: true` are set globally: before each test, call history and unconsumed `*Once` queues are cleared, implementations are reset to the original passed to `vi.fn(impl)` (so the shared-mock defaults persist), and `vi.spyOn` spies are restored — use `mockReturnValueOnce`/`mockResolvedValueOnce` for per-test behavior. Cast mocks with `as unknown as Mock` (Prisma generics break `vi.mocked` inference).
- Test files are typechecked by `next build` — they must pass `npx tsc --noEmit`.

## Deployment
- **Hosting**: Coolify on the user's netcup VPS (Nixpacks build pack) since 2026-12-14. **Every push to `master` deploys to production**: build `npm run coolify-build`, start `npm run coolify-start`, rolling update gated by a healthcheck on `/`. Domains: `quiramenequoi.fr` (canonical), `www.quiramenequoi.fr`, `qui-ramene-quoi.fr` and `www.qui-ramene-quoi.fr`.
- **Database**: PostgreSQL 17 run by Coolify on the same server, private (not reachable from the Internet). The former Prisma Postgres database, attached to the Vercel project, is kept untouched as a backup until it is deleted: never write to it.
- **Vercel** (former host): the `whobringwhat` project is paused, so pushes only create "Blocked" deployments that are never built. [vercel.json](vercel.json) and the `build` script only apply there.
- **Daily purge**: [/api/cron/purge](app/api/cron/purge/route.ts) deletes lists (and their items) whose `updateAt` is older than 2 years. A Coolify scheduled task runs `npm run cron:purge` inside the container every day at 03:00 (server time); [scripts/cron-purge.mjs](scripts/cron-purge.mjs) calls the route on `127.0.0.1` with `Authorization: Bearer ${CRON_SECRET}`. The route is `runtime = "nodejs"`, `dynamic = "force-dynamic"`. Never run the task by hand to test it: it deletes data.
- **Required env vars**: one of `DATABASE_URL` / `POSTGRES_URL` / `PRISMA_DATABASE_URL` (resolved in this order in both [lib/prisma.ts](lib/prisma.ts) and [prisma.config.ts](prisma.config.ts)), plus `CRON_SECRET`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (mandatory outside Vercel: without it better-auth derives its base URL from the internal request behind the proxy), and optionally `NEXT_PUBLIC_APP_URL` (defaults to `https://quiramenequoi.fr`).
- [next.config.ts](next.config.ts) sets `output: "standalone"`, applies global security headers (`Strict-Transport-Security: max-age=63072000`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, restrictive `Permissions-Policy`, `Referrer-Policy: strict-origin-when-cross-origin`) and permanently redirects `www.quiramenequoi.fr`, `qui-ramene-quoi.fr` and `www.qui-ramene-quoi.fr` to the canonical origin (Vercel did it at the domain level; on Coolify the app has to). HSTS deliberately has no `includeSubDomains`/`preload`.

## Project Architecture

**QuiRamèneQuoi** is a French list-sharing app (Next.js 16 App Router, React 19, PostgreSQL via Prisma 7). Anyone with the URL of a list can read and edit it — there is no auth or ownership model. Discoverability is prevented by the unguessable `crypto.randomBytes(12).toString("base64url")` ID and `noindex, nofollow` metadata on `/[id]`.

### Database (Prisma → PostgreSQL)
- Provider is `postgresql`. The Prisma client is generated to [lib/generated/prisma/](lib/generated/prisma/) (gitignored from ESLint, never edit it).
- Connection uses the `driverAdapters` preview feature with `@prisma/adapter-pg` and a `pg` Pool — see [lib/prisma.ts](lib/prisma.ts). Use the exported `prisma` singleton everywhere; do not instantiate `PrismaClient` directly.
- Schema in [prisma/schema.prisma](prisma/schema.prisma):
  - `List`: `id` (string, unique, generated by collision-retry loop in [actions/create-list.ts](actions/create-list.ts)), `title`, `item[]`, timestamps.
  - `Item`: auto-incrementing `id`, `listId`, `title`, `who` (optional — the person bringing the item, **not** a quantity).

### App Router structure
- `/` → landing page with a `StartButton` that calls `redirectList()` to create an empty list and redirects to `/[id]`.
- `/[id]` → server-rendered list view; renders `<E404 />` if the ID is not found. Marked `noindex, nofollow`.
- `/about`, `/guide`, `/faq`, `/privacy`, `/terms` → static pages linked from the global footer in [app/layout.tsx](app/layout.tsx).
- SEO/PWA assets generated dynamically: [app/sitemap.ts](app/sitemap.ts), [app/robots.ts](app/robots.ts), [app/manifest.ts](app/manifest.ts), [app/opengraph-image.tsx](app/opengraph-image.tsx), [app/icon.tsx](app/icon.tsx), [app/apple-icon.tsx](app/apple-icon.tsx). The layout injects `Organization` + `SoftwareApplication` JSON-LD.

### Server Actions ([actions/](actions/))
All mutations are server actions ("use server"); the app has no other API routes besides the cron.
- Every action is **rate-limited by IP** via the in-memory bucket in [lib/rate-limit.ts](lib/rate-limit.ts). Limits are per-action (e.g. `create-list`: 5/min, `add-item`: 30/min). The bucket is process-local: production runs a single container, so all requests share it, but it resets on every restart or deploy.
- Inputs are validated with **Zod** schemas defined inline in each action; actions accept either `FormData` or the inferred input type and return `{ success, data?, error? }`.
- After mutating, actions call `revalidatePath('/${listId}')`.
- Hard cap: `MAX_ITEMS_PER_LIST = 500` enforced in [actions/add-item.ts](actions/add-item.ts).
- `create-list` retries on Prisma `P2002` (unique-constraint collision on `id`) with a fresh random ID.

### UI conventions
- Radix UI primitives wrapped in [components/ui/](components/ui/) (button, dropdown-menu, toast). Toaster mounted globally in [app/layout.tsx](app/layout.tsx).
- Theme via `next-themes` with `attribute="class"`, system default — see [components/theme/](components/theme/).
- Tailwind v4 with `@tailwindcss/postcss`. Custom fonts loaded via `next/font/google`: Nunito (`--font-nunito`), Nunito Sans (`--font-nunito-sans`, body), Syne (`--font-syne`, wordmark).
- Path alias: `@/*` → repo root (see [tsconfig.json](tsconfig.json)).

## Conventions
- All UI strings are hardcoded in **French**. There is no i18n layer — match the existing tone when adding copy.
- TypeScript is `strict`. Prettier is configured with `prettier-plugin-tailwindcss` (see [.prettierrc](.prettierrc)) — class ordering is automatic.
- ESLint extends `next/core-web-vitals` + `next/typescript` and **must** keep `lib/generated/**/*` ignored.
- When adding a new mutation, follow the existing pattern: server action + Zod schema + IP rate-limit + `revalidatePath` + `{ success, error }` return shape. Don't introduce REST/tRPC endpoints.
