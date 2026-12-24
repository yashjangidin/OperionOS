# Deployment

## Release

This is the first release on the new data layout. Nobody should work in the app during steps 3 to 5 (about 10 minutes).

`OPERION_TOKEN` = output of `gcloud auth print-access-token`.

1. `npm run check`, then push the release to a branch and wait for a green Vercel preview build.
2. `firebase deploy --only firestore:indexes`. Harmless for the old site. Wait until every index says Enabled, or lists stay empty.
3. `firebase deploy --only firestore:rules`. From here the old site cannot save, so nothing gets lost during the move.
4. `node tools/migrate.mjs`, look at the counts, then `node tools/migrate.mjs --write`. It saves a backup in `backups/` first. Running it twice is safe.
5. Push to `main`. Vercel publishes it. `vercel.json` adds the security headers.
6. Sign in as owner, admin and employee and open one project each. Everyone reloads the page.

### Way back

1. In Vercel, Deployments, pick the previous one, Instant Rollback.
2. Put the previous rules file back and deploy it.
3. `node tools/migrate.mjs --restore backups/FILE.json` puts the old lists back. Work done after the release stays stored, but the old site does not show it. Do not run `--write` again after that without checking: it would overwrite newer edits of the same tasks.

Before every later release: `npm run check`, then push to `main`.

## Settings

- Vercel needs the `VITE_FIREBASE_*` names from `.env.example`. They are safe in a browser; the rules protect the data.
- Firebase: turn on email and password sign-in, and add the site's domain under Authentication, Settings, Authorized domains.
- The security headers allow only this site and Firebase. A new outside service must be added to `Content-Security-Policy` in `vercel.json`.

## Backup

Settings, Export gives the owner one JSON file with the company's data. Do it weekly and keep it off this computer. Firebase's own scheduled backups need the paid plan. Private tasks, comments, task history and uploaded files are not in it.
