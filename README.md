# ShopFlow

ShopFlow is a SaaS platform where anyone can spin up a **mini-shop storefront** and sell through **AI sales agents on WhatsApp and Telegram**. Shop owners manage products, inventory and orders from one dashboard; customers buy in-app or straight from a chat conversation.

## Features

**Mini shops**
- Storefront builder with shop header (logo, tagline, banner), 10 theme colors, product gallery with image swipe and full-image product pages
- Installable PWA (Add to Home Screen on iPhone, Android and Windows) with real shop icons
- Shareable shop links and WhatsApp ordering

**AI sales agents**
- WhatsApp and Telegram agents that chat with customers, recommend products and take orders
- Agent Brain configuration — bring your own provider (OpenAI, Z.ai GLM, or any custom OpenAI-compatible endpoint with your own API key)
- Silent retry on provider failures: the customer only ever sees the typing animation; errors are logged to the admin side
- Quick FAQ management with per-shop questions and answers

**Orders, checkout and payments**
- Order in app (cart → address/phone → payment) or order on WhatsApp
- Cash on Delivery (marked as *order placed*, shop gets notified) and online payment
- Paystack built in: platform-collected mode (admin receives funds, tracks what each shop earned and owes) or shop-owned API keys mode
- Stripe and Flutterwave gateway slots prepared for additional countries
- Webhook confirmation for verified payments and a payment-success page with countdown redirect back to the shop (cart cleared)
- Structured payout accounts: multiple Mobile Money numbers and multiple bank accounts per shop

**Admin and shop operations**
- Wallet per shop with **available** and **pending** balances (admin releases funds for withdrawal) plus transaction ledger
- Transaction ledger for the platform: money in, money out, everything in between
- Notification bell (top right) — payment, order and COD events for admin and shop owners
- Inventory linked to shop products: AI agents know stock levels and purchases auto-deduct
- POS-style order ↔ inventory linkage
- Admin-only settings surface, soft delete + recycle bin (nothing is ever hard-deleted), filterable data tables

## Tech stack

- Next.js 16 (App Router) · React 19 · TypeScript
- Tailwind CSS 4 · shadcn/ui · Radix primitives · vaul bottom sheets
- Prisma 6 + SQLite
- PWA (manifest + service worker + installable icons)
- bun as the package manager / runtime

## Getting started

```bash
# 1. install dependencies
bun install

# 2. create your env file
cp .env.example .env
#    DATABASE_URL="file:./db/custom.db" works out of the box

# 3. create the database schema and Prisma client
bunx prisma db push

# 4. run the dev server on http://localhost:3000
bun dev
```

Production build:

```bash
bun run build
bun start          # serves .next/standalone on the configured port
```

## Project structure

```
prisma/schema.prisma        # data model (users, shops, products, orders, payments, wallet, agents…)
src/app                     # App Router pages — storefront, shop dashboard, admin console
src/app/api                 # 63 API routes (auth, shops, products, orders, payments, agents, admin…)
src/components              # UI components (shadcn/ui base + feature components)
src/lib                     # agent runtime, payments, notifications, crypto helpers
scripts                     # integration test scripts and maintenance utilities
public                      # icons, PWA manifest, service worker, static assets
examples                    # small reference snippets (websocket sample)
tests                       # test helpers
```

## Notes

- Secrets never live in this repository: `.env` and local databases are gitignored, and gateway credentials (Paystack/Stripe/Twilio) are stored encrypted (`enc.v1`) in the database, never in code.
- The SQLite database file is not committed. A fresh clone creates its own database via `bunx prisma db push`.
- Binary assets (icons, screenshots, demo images) and the lock files are stored base64-encoded under `assets.b64/` in numbered chunks — `bun install` (postinstall) restores them automatically via `scripts/decode-assets.sh`.
- The default admin portal lives at `/#/admin/login`; shop owners sign in from the main page.
