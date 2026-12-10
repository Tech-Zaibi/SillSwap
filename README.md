# SkillSwap

SkillSwap is a skill-based micro-freelancing platform. Members earn **Skill Tokens** by completing tasks and spend them to hire other members. Tokens are held in **escrow** until the requester approves the submitted work.

> **Project status:** SkillSwap has a React frontend and an Express API backed by SQLite or PostgreSQL. The API owns authentication, task workflows, escrow accounting, reviews, notifications, and uploaded files.

## Features

### Members

- Register, sign in, update a profile, and browse member profiles.
- Browse and filter open tasks, post tasks, and apply to tasks.
- Define acceptance criteria and an estimated effort for each task.
- Manage posted tasks, applications, active work, and task history.
- Start work, submit files or links, request revisions, approve delivery, or raise a dispute.
- View available and escrowed tokens, transaction history, and notifications.
- Leave reciprocal reviews after completed work and view community reliability signals.

### Administrators

- View marketplace statistics and manage users.
- Review tasks, disputes, overdue-review escalations, and transactions.
- Resolve disputes by releasing the escrowed tokens to the provider or refunding the requester.

### Interface

- Responsive member and administrator interfaces styled with **Tailwind CSS v4**.
- Page transitions, task progress indicators, accessible form feedback, and notifications.

## Tech stack

- React 18 and React Router 6
- Express 5 API with JWT authentication and bcrypt password hashing
- SQLite by default, with PostgreSQL support through `DATABASE_URL`
- Vite 5
- Tailwind CSS 4 with the Vite plugin
- Vitest and jsdom for automated tests

## Run locally

Install Node.js and npm, then run:

```bash
npm install
npm run dev
```

Vite prints the local development URL, usually <http://localhost:5173>.
The development server starts the API on <http://localhost:3001> as well.

The API uses SQLite at `server/data/skillswap.db` by default. Set `DATABASE_URL` to use PostgreSQL. Other optional settings include `JWT_SECRET`, `PORT`, `CLIENT_ORIGIN`, `STUDENT_ONLY`, `ALLOWED_STUDENT_DOMAINS`, and `UPLOADS_DIR`. Production deployments must configure a strong `JWT_SECRET`.

Other useful commands:

```bash
npm test       # Run the automated tests
npm run build  # Create a production build in dist/
npm run preview # Preview the production build locally
```

## Demo accounts

Demo accounts are seeded automatically when the server starts with an empty database:

| Role | Email | Password |
|---|---|---|
| Member | `ali@demo.com`, `sara@demo.com`, `hamza@demo.com`, `ayesha@demo.com`, `bilal@demo.com`, `zara@demo.com` | `password123` |
| Admin | `admin@skillswap.com` | `admin123` |

Use the **Switch user** menu in the navbar to move between demo accounts. Demo login is disabled in production.

**Security note:** These seeded credentials are for local demonstration only. Change or disable them before deploying a non-demo environment.

## Try the task and escrow workflow

1. Sign in as Ali and open **Build a Figma prototype for a food delivery app**.
2. The task reward was reserved from Ali's balance when it was posted. Accept Zara's application.
3. Switch to Zara, open the task, start work, and submit the result.
4. Switch back to Ali, review the submission, approve it, and leave a review. The escrowed tokens are released to Zara.
5. If the requester does not review within 24 hours, they receive a reminder and another 24-hour grace period. Unresolved work is escalated to administrators with escrow still locked.
6. Switch to the admin account to review marketplace users, tasks, disputes, review escalations, and transactions.

Either participant can dispute work while it is in progress or submitted, with optional evidence links. The other participant has 48 hours to respond. Administrators decide whether escrow is released or refunded.

## Project structure

```text
src/
  domain/             Business rules and models, independent of React
    Wallet.js         Token balances and escrow accounting
    models/User.js    User and Admin classes
    taskStatus.js     Valid task-state transitions
    errors.js         Domain and validation errors
    constants.js      Categories and workflow limits
  services/           Frontend API clients
  context/            Authentication and toast state
  hooks/              Shared React hooks
  components/         Reusable interface components
    ui/               Shared form, button, dialog, and table components
  pages/              Landing, member, and administrator screens
  utils/              Validation, formatting, and helper functions
  tests/              Unit and page-rendering tests
server/
  db/                 SQLite/PostgreSQL schemas, migrations, and demo seed data
  repositories/       Database access
  services/           Server-side business rules and workflows
  routes/             Express API endpoints
  tests/              API and integration tests
```

Tailwind's theme and application-level animations are defined in `src/index.css`. The frontend calls the Express API; server-side services and database transactions enforce business rules.

## Design and workflow rules

- New accounts receive **10 Skill Tokens**.
- Task rewards are reserved when the task is posted and adjusted atomically if its reward changes.
- A selected provider must start within **24 hours** or the task is cancelled and escrow refunded.
- Requesters have **24 hours** to review submitted work, then receive a reminder and a further **24-hour grace period**. Administrators decide the outcome after escalation; funds are not released automatically.
- Either participant may dispute work in progress or submitted work. The other party has **48 hours** to provide a response and optional evidence link.
- Both participants may leave one review after a task is completed.
- Requesters can ask for up to **2 revision rounds** before raising a dispute.
- Cancelling a task with reserved escrow refunds the requester.
- Administrators settle disputes by releasing the escrow or refunding the requester.
- Tokens are virtual and have no cash value.

## Architecture concepts

| Concept | Example |
|---|---|
| Encapsulation | Private balance fields in `domain/Wallet.js` and the private wallet in `domain/models/User.js` |
| Inheritance | `Admin` extends `User` in `domain/models/User.js` |
| Polymorphism | `getDashboardRoute()` and `getPermissions()` are specialized by `Admin` |
| Collections and iteration | Task filtering, dashboard lists, wallet history, and admin statistics |
| Modular design | Pages call service modules; services own data access and domain operations |
| Error handling | Domain errors, field validation, toast notifications, and `ErrorBoundary` |
| Testing | Wallet, task-state, escrow-flow, and page-rendering tests in `src/tests/` |
