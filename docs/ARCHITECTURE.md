# OperionOS Architecture

React single-page app (Vite, TypeScript). `src/main.tsx` mounts `src/app/WorkspaceApp.tsx`. Firebase Auth signs people in; Firestore holds the data and its rules enforce every permission. There is no server of our own.

## Code

| Part | File |
|---|---|
| Shell, pages, dialogs | `src/app/WorkspaceApp.tsx` |
| Addresses (`#/project/ID/board?task=ID`) | `src/app/route.ts` |
| Live data for the signed-in person | `src/app/useSession.ts` |
| Every database read and write | `src/services/workspace.ts` |
| Rules of the product: who may do what, dates, repeats, filters | `src/app/utils.ts` |
| Safe text formatting | `src/app/richText.ts` |
| Permissions on the server | `firestore.rules`, tested by `rules-tests/test.mjs` |

## Data

`operionProfiles/{uid}` is a person. `operionWorkspaces/{ws}` holds only company facts. Everything else is below it, one document per item:

`tasks` (with `feed` and `files`), `projects` (with `files`), `clients`, `templates`, `articles`, `time`, `notifications`, `audit`.

- The owner is the `ownerEmail` on the workspace, never a role written in a profile.
- A removed person keeps the profile with `active: false`.
- All open tasks are loaded live. Completed tasks load newest first, 200 at the start. Project progress is counted by the database, so it is right even when old tasks are not loaded.
- Files live inside Firestore, up to 700 KB each. Anything bigger is added as a link.
- The audit log can only be added to.

## Roles

| | Owner | Admin | Employee |
|---|---|---|---|
| Projects, clients, templates, reports, approvals | yes | yes | no |
| Invite, remove, change roles, company name | yes | no | no |
| Tasks | all | all | only their own |
| Private tasks | own only | own only | own only |

Hidden buttons are for comfort only. The rules file is what protects the data.

Client passwords are never stored. A client's Access list says only which password manager holds them.
