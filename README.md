# SkillSwap

SkillSwap is a project-based learning platform for Bahria University. Students build guided portfolio projects, improve through AI pre-audits and peer review, and earn verified badges and virtual Skill Tokens. A peer marketplace supports collaboration and help with project work.

## Implemented Modules

- Campus identity, registration, JWT login, email-domain checks, OTP verification, and public profiles.
- Mock-project tracks for Backend, Frontend, Database, and UI/UX.
- GitHub repository extraction, AI pre-audit, peer review, appeals, and badge/token rewards.
- Request and offer listings, effort-tier pricing, Mock Viva Arena, and pairwise anti-collusion cooldowns.
- Atomic PostgreSQL escrow, revisions, mutual cancellation, disputes, auto-release, and token burns.
- Contract-scoped audit chat using REST polling.
- Double-entry token ledger and transaction history.
- Streak tracking, streak shields, urgent flares, offer boosts, and portfolio showcases.
- Administrator queues for disputes, AI appeals, peer-review flags, and user suspension.
- Contact-query handling.

## Technology Stack

- React 18, React Router 6, Vite 5, Tailwind CSS 4
- Node.js, Express 5
- PostgreSQL 16
- JWT and bcrypt
- Gemini or Groq AI adapters with a safe mock fallback
- Vitest, jsdom, and Supertest

## Local Setup

1. Install Node.js 20+, npm, and PostgreSQL 16 on your computer.
2. In PowerShell, copy `.env.example` to `.env`:

```bash
Copy-Item .env.example .env
```

3. Open `psql` as the PostgreSQL administrator (for example, from SQL Shell) and create the local application role and database:

```sql
CREATE ROLE skillswap WITH LOGIN PASSWORD 'skillswap_dev_password';
CREATE DATABASE skillswap OWNER skillswap;
```

The `.env.example` connection string is configured for this local role and database. If you choose a different password, update `DATABASE_URL` in `.env` to match.

4. Install dependencies, initialize the database, and start the app:

```bash
npm install
npm run db:init
npm run dev
```

Open <http://localhost:5173>. The API runs at <http://localhost:3001>.

## Demo Accounts

| Role | Email | Password |
|---|---|---|
| Student | `02-131232-078@student.bahria.edu.pk` | `password123` |
| Student | `02-131232-066@student.bahria.edu.pk` | `password123` |
| Student | `02-131232-041@student.bahria.edu.pk` | `password123` |
| Admin | `admin@student.bahria.edu.pk` | `admin123` |

The development OTP is exposed only for local demonstration and must be disabled in production.

## Commands

```bash
npm run dev        # Run Vite and Express concurrently
npm test           # Run unit and API tests
npm run build      # Create the production frontend bundle
npm run db:schema  # Apply the PostgreSQL schema
npm run db:seed    # Seed demo data
npm run db:init    # Apply schema and seed data
npm start          # Run the Express server
```

## Production Build

Set `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, and `CLIENT_ORIGIN`. Configure at least one AI provider or leave the mock adapter enabled as a fallback.

```bash
npm run db:init
npm run build
npm start
```

The Express server serves the built frontend and API from the configured port.

## Project Structure

```text
src/                 React UI and API client
server/              Express API and domain/business services
server/domain/       State machines, strategies, commands, and domain errors
server/services/     Authentication, projects, marketplace, chat, AI, and admin services
db/schema.sql        PostgreSQL schema
db/seed.sql          Realistic demo data
docs/                Project proposal, SRS, SDS, and diagrams
```

## Security and Token Rules

- Skill Tokens are virtual and have no cash value.
- Registration grants the configured starter balance.
- Escrow is locked atomically and can only be released or refunded through the ledger.
- Mock-project payouts are subject to one-time, cooldown, and token-ceiling checks.
- Contract disputes require admin resolution or configured automated expiry behavior.
