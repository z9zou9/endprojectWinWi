# WinWi Platform

A CPA rewards website where users complete offers (installs, surveys, games, sign-ups) to earn USD, then cash out via PayPal, Crypto, or Gift Cards.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/cpa-platform run dev` — run the frontend (port 23366)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Optional env: `GROQ_API_KEY` — for Llama4 fallback in AI chat (Gemini is primary)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS + shadcn/ui + Framer Motion
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Auth: Custom session-based auth (bcrypt + cookie sessions)
- AI: Gemini 2.5 Flash (primary) + Groq Llama4 (fallback)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- Frontend: `artifacts/cpa-platform/src/`
  - Pages: `src/pages/` (Dashboard, Offers, Withdrawals, Clans, Profile, Admin/*, Landing, etc.)
  - Components: `src/components/` (AuthModal, OfferCard, WinWiAI, layout/*, etc.)
- API Server: `artifacts/api-server/src/`
  - Routes: `src/routes/` (auth, users, offers, tracking, withdrawals, notifications, admin, offerwall, ai, push, coupons, clans)
  - Lib: `src/lib/` (auth, config, intelligence, scamalytics, offerwallRates, sseManager, userLevel)
- DB Schema: `lib/db/src/schema/` (auth.ts, platform.ts)
- API Spec: `lib/api-spec/openapi.yaml`

## Architecture decisions

- Custom session auth (not Replit Auth) — sessions stored in DB, bcrypt password hashing
- Offerwall integrations via server-side postback tracking (click_id → conversion)
- AI chat uses Gemini as primary model with Groq Llama4 as seamless fallback
- Groq OpenAI client instantiated lazily to avoid startup crashes when `GROQ_API_KEY` is absent
- `/api/auth/user` returns `{ user: null }` (not 401) for unauthenticated users — frontend checks this to decide auth state

## Product

- Landing page with hero, features, payment methods, and sign-up CTA
- User dashboard with balance, activity, and stats
- Offers page with offerwall integrations (AdToWall, Offery, Adswedmedia, Playtime, Zadfly, Pixylabs, FlexWall)
- Cashout/Withdrawals with multiple payout methods (Binance, CWallet, USDT, PayPal, Visa Gift Card)
- Clans system for group competition and social features
- AI chat assistant (WinWi AI) personalized per user based on their offer history
- Admin panel with full platform management (users, offers, withdrawals, conversions, fraud, analytics)
- Push notifications, notification stream (SSE), coupon system

## Gotchas

- Run codegen after every OpenAPI spec change: `pnpm --filter @workspace/api-spec run codegen`
- OpenAPI body schemas must use entity-shaped names (not `<OperationId>Body`) to avoid TS2308 collision
- `GROQ_API_KEY` is optional — AI chat falls back gracefully when absent
- DB schema is in `lib/db/src/schema/auth.ts` and `platform.ts`
- The `lib/integrations/*` packages are the Replit AI integration wrappers

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
