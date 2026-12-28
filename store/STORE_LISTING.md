# OperionOS in the Chrome Web Store: what goes where

File to upload: `operionos-extension.zip` (from this folder).

## 1. Store listing
- **Title and summary** come from the file by themselves.
- **Category:** Workflow & Planning (under Productivity)
- **Language:** English
- **Store icon:** `icon-128.png`
- **Screenshots:** `screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png`
- **Small promo tile:** `promo-440x280.png`
- **Homepage:** https://operion-os.vercel.app
- **Description:**

```
OperionOS is a workspace where agencies plan projects, tasks and clients. This extension brings your work into the browser.

- See what is left: late work first, then today, then the next days. The number on the icon tells you without a click.
- Add a task or a reminder in one line, such as "Call Rao tomorrow 4pm", from any page. If you want, the page you are on is added to the task.
- Reminders and messages arrive even when OperionOS is closed, as long as your browser is running.
- Finish a reminder, or be reminded again in 10 minutes, right from the alert.
- One short summary in the morning tells you what today holds.

You need an OperionOS account. Sign in with the same email and password as on operion-os.vercel.app.

No ads, no tracking. The extension does not read the content of the websites you visit.
```

## 2. Privacy
- **Single purpose:**

```
Shows the signed-in person's OperionOS tasks and reminders, lets them add a task or reminder, and notifies them when something is due.
```

- **storage:** `Keeps the signed-in person's name, open tasks and reminders on their device, so the window opens at once and nothing is announced twice.`
- **alarms:** `Wakes the extension at the time of a reminder, and every five minutes to look for new reminders and messages.`
- **notifications:** `Shows due reminders, new messages and one short summary in the morning.`
- **activeTab:** `When the person opens the extension, it reads the title and address of the current tab, so they can add that page to a task by ticking a box.`
- **Host permission (operion-os.vercel.app):** `Finds an open OperionOS tab to bring it to the front instead of opening another, and tells the OperionOS page that the extension is installed, so the same reminder is not announced twice.`
- **Remote code:** No, I am not using remote code.
- **Data collected, tick these:** Personally identifiable information (name, email) / Authentication information (password for signing in) / Personal communications (messages from the team) / Web history (address of the page, only when the person adds it to a task) / User activity: no / Location: no / Health: no / Financial: no / Website content: no
- **Tick all three certifications** (not sold, not used for other purposes, not for creditworthiness).
- **Privacy policy:** https://operion-os.vercel.app/privacy.html

## 3. Distribution
- Free of charge.
- **Visibility:** Unlisted (only people with the link find it). Public shows it to everybody in the search.
- All regions.

## 4. Test instructions
Google's reviewers need a login. Create a separate company at https://operion-os.vercel.app only for them, add two or three made-up tasks, and enter its email and password in the fields there. Never use your own login or a team member's.

```
1. Click the OperionOS icon and sign in with the test account.
2. The window shows the open tasks. Type "Call Rao tomorrow 4pm" and press "Add task" or "Remind me".
3. Type "Test in 2 min", press "Remind me" and close the OperionOS website. A notification appears after two minutes.
```

## Later: a new version
Raise `version` in `package.json`, run `npm run build`, and upload the new `dist/operionos-extension.zip` under Package. Everybody gets it by itself.
