# OperionOS

OperionOS is a role-based project and task management workspace for employers, administrators, and employees. It provides project organization, task assignment, due dates, status tracking, multiple assignees, creator history, team roles, and responsive dashboard views.

## Features

- Projects with list, board, week and six-week calendar, files and progress
- Tasks with several people, subtasks, tags, dates, priorities, repeats, files, comments and full history
- Approval step: work goes to review, a manager approves it or asks for changes
- Clients with contacts, notes, projects and ready-made WhatsApp updates
- Project templates, five of them ready to use
- Knowledge base, inbox, search (Ctrl K), time log
- Reports per person and project, CSV and JSON export, security log
- Private tasks that only their owner can read
- Works on phone and desktop

## Roles

- **Owner**: everything, including inviting and removing people, roles and company settings.
- **Admin**: projects, clients, templates, all tasks, approvals and reports. Cannot manage people.
- **Employee**: own tasks, comments, files and time. Can add tasks only for themselves.

`firestore.rules` enforces this. See `docs/ARCHITECTURE.md`.

## Getting Started

Needs Node.js 24 and, for the local database, Java 21.

```bash
npm install
npm run practice
```

This opens a made-up company on local emulators at `http://127.0.0.1:5180`. The practice logins are printed at the start. It never touches real data.

To run against a real Firebase project, copy `.env.example` to `.env.local`, fill it in and use `npm run dev`. Never commit `.env.local`.

## Production Build

```bash
npm run build
```

Writes `dist/`.

## Deployment

See `docs/DEPLOYMENT.md`.

## Project Structure

```text
src/app/              The product: pages, dialogs, rules of the product, styles
src/services/         Firebase sign-in and every database read and write
firestore.rules       Who may read and change what
rules-tests/          Tests for those rules
tools/                Practice company, data migration, emulators
docs/                 Architecture and deployment
```

`src/App.tsx`, `src/website`, `src/workspaces` and `server/` belong to an older version and are not part of the running app.

## Verification

```bash
npm run check
```

Runs the type check, build, unit tests, migration test and rules tests.
