# WhiteBank Lending MVP

A staff web app for one personal loan, covering application, automated credit decision, referral review, approval and booking. Built for the AI'm Ready Product Engineer Challenge.

> **Simulated services:** the credit bureau, KYC/AML, core banking, e-signature and disbursement are simulations inside this repo. No real providers, money, or personal data are involved. All data is synthetic.

## Stack
pnpm + Turborepo monorepo · NestJS 11 / TypeORM / PostgreSQL (`apps/api`) · Next.js 16 / Tailwind 4 / shadcn/ui (`apps/backoffice`).

## Run locally
```bash
corepack enable
pnpm install
cp .env.example .env
pnpm db:up        # Postgres 16 in Docker
pnpm dev          # api :4000, backoffice :3000
pnpm test
```

## Repo layout
See [AGENTS.md](AGENTS.md). Design notes live in `docs/design/` and ADRs in `docs/adr/`.

## Status
Scaffold only. Features land through OpenSpec changes in `openspec/changes/`.
