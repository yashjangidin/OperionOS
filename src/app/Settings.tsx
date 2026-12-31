import { useState } from "react";
import { changePassword } from "../services/firebaseAuth";
import { exportAll, renameCompany, savePrefs, updateMember, watchAudit } from "../services/workspace";
import { useApp } from "./AppContext";
import { DesktopAlerts } from "./Helper";
import { chime } from "./sound";
import { deviceIsStill, motionOn, setMotion } from "./theme";
import type { AuditEntry } from "./types";
import { download, Loading, PageHead, PasswordField, useSubmit, useWatch } from "./ui";
import { field, today } from "./utils";

export default function Settings() {
  const { owner } = useApp();
  return (
    <>
      <PageHead title="Settings" />
      <div className="two-columns">
        <Profile />
        <Password />
        <Alerts />
        <Extension />
        {owner && <Company />}
        {owner && <Export />}
      </div>
      {owner && <Audit />}
    </>
  );
}

function Profile() {
  const { who, user } = useApp();
  const [saved, setSaved] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    setSaved(false);
    const name = field(form, "name");
    if (!name) throw new Error("Add your name.");
    await updateMember(who, user.email, { name, phone: field(form, "phone") });
    setSaved(true);
  }, "Could not save.");
  return (
    <section className="card">
      <h3>You</h3>
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Name
          <input name="name" defaultValue={user.name} maxLength={100} required />
        </label>
        <label>
          WhatsApp number, with country code
          <input name="phone" type="tel" defaultValue={user.phone} maxLength={30} />
        </label>
        <p className="muted">{user.email}</p>
        {error}
        {saved && <p role="status">Saved.</p>}
        <button className="primary-button" type="submit" disabled={busy}>
          Save
        </button>
      </form>
    </section>
  );
}

function Alerts() {
  const { who, prefs, run } = useApp();
  return (
    <section className="card">
      <h3>Desktop alerts</h3>
      <div className="stack">
        <p className="muted">
          Deadlines, approvals, reminders and messages pop up on this computer while OperionOS is open, also behind other programs. When it is fully closed, nothing can arrive. Tip: in Chrome or Edge, install OperionOS from the menu of the browser
          and let it start with the computer.
        </p>
        <DesktopAlerts />
        <label className="check">
          <input type="checkbox" checked={prefs.chatAlerts !== false} onChange={(event) => run(savePrefs(who, { chatAlerts: event.target.checked }), event.target.checked ? "Chat notifications are on." : "Chat notifications are off.")} />
          Also for chat messages
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.sounds !== false} onChange={(event) => run(savePrefs(who, { sounds: event.target.checked }), event.target.checked ? "Sounds are on." : "Sounds are off.")} />
          Sounds for new tasks, reminders and the watcher
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.watcher !== false} onChange={(event) => run(savePrefs(who, { watcher: event.target.checked }), event.target.checked ? "He is watching." : "He is gone.")} />
          The watcher may show up now and then
        </label>
        {deviceIsStill() && (
          <label className="check">
            <input type="checkbox" defaultChecked={motionOn()} onChange={(event) => setMotion(event.target.checked)} />
            Play animations here, although this device has them switched off
          </label>
        )}
        <div className="page-actions">
          <button className="secondary-button" type="button" onClick={() => chime("task")}>
            Hear new task
          </button>
          <button className="secondary-button" type="button" onClick={() => chime("reminder")}>
            Hear reminder
          </button>
        </div>
      </div>
    </section>
  );
}

function Extension() {
  const [state] = useState(() => document.documentElement.dataset.extension);
  if (navigator.maxTouchPoints > 0 && window.innerWidth <= 820) return null; // phones cannot install one
  return (
    <section className="card">
      <h3>Browser extension</h3>
      <div className="stack">
        <p>For Chrome and Edge. Reminders and messages arrive even when OperionOS is closed, as long as the browser runs. A click on the icon shows what is left and adds a task or a reminder from any page.</p>
        {state ? (
          <p role="status">{state === "on" ? "It is installed and signed in." : "It is installed. Click its icon next to the address bar and sign in."}</p>
        ) : (
          <ol className="steps">
            <li>Download the file and unpack it: right-click it, then Extract all. Keep the folder, the browser needs it.</li>
            <li>
              Open <strong>chrome://extensions</strong> in Chrome, or <strong>edge://extensions</strong> in Edge.
            </li>
            <li>Switch on Developer mode, press Load unpacked and choose that folder.</li>
            <li>Click the puzzle icon, pin OperionOS, open it and sign in.</li>
          </ol>
        )}
        <a className={state ? "secondary-button" : "primary-button"} href="/operionos-extension.zip" download>
          {state ? "Download the newest version" : "Download the extension"}
        </a>
      </div>
    </section>
  );
}

function Password() {
  const [saved, setSaved] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    setSaved(false);
    const next = String(form.get("next"));
    if (next.length < 8) throw new Error("Use at least 8 characters.");
    await changePassword(String(form.get("current")), next);
    element.reset();
    setSaved(true);
  }, "Could not change the password.");
  return (
    <section className="card">
      <h3>Password</h3>
      <form className="stack" onSubmit={onSubmit}>
        <PasswordField name="current" placeholder="Current password" />
        <PasswordField name="next" placeholder="New password, 8 or more characters" autoComplete="new-password" />
        {error}
        {saved && <p role="status">Password changed.</p>}
        <button className="primary-button" type="submit" disabled={busy}>
          Change password
        </button>
      </form>
    </section>
  );
}

function Company() {
  const { who, workspace } = useApp();
  const [saved, setSaved] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    setSaved(false);
    const name = field(form, "companyName");
    if (!name) throw new Error("Add the company name.");
    await renameCompany(who, name);
    setSaved(true);
  }, "Could not save.");
  return (
    <section className="card">
      <h3>Company</h3>
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Company name
          <input name="companyName" defaultValue={workspace.companyName} maxLength={120} required />
        </label>
        {error}
        {saved && <p role="status">Saved.</p>}
        <button className="primary-button" type="submit" disabled={busy}>
          Save
        </button>
      </form>
    </section>
  );
}

function Export() {
  const { who } = useApp();
  const [step, setStep] = useState("");
  const { busy, error, onSubmit } = useSubmit(async () => {
    setStep("");
    const backup = await exportAll(who, (done, of) => setStep(`${Math.round((done / of) * 100)}%`));
    download(`operionos-backup-${today()}.json`, "application/json", JSON.stringify(backup, null, 1));
    setStep(`Done: ${Object.keys(backup.docs).length} entries saved. Keep the file somewhere else than on this computer.`);
  }, "Could not make the backup. Nothing was saved, try again.");
  return (
    <section className="card">
      <h3>Backup</h3>
      <form className="stack" onSubmit={onSubmit}>
        <p className="muted">Everything you can see, in one file: people, clients, projects, tasks with comments, history and files, time, docs, goals and your chats. Other people's private tasks and chats are not in it, and no passwords. Do it once a week.</p>
        {error}
        <button className="secondary-button" type="submit" disabled={busy}>
          {busy ? `Collecting... ${step}` : "Download the backup"}
        </button>
        {!busy && !error && step && <p role="status">{step}</p>}
      </form>
    </section>
  );
}

function Audit() {
  const { who, nameOf } = useApp();
  const { data, error } = useWatch<AuditEntry[]>((onData, onError) => watchAudit(who.ws, onData, onError), "audit");
  return (
    <>
      <h3>Security log</h3>
      <p className="muted">Changes to people, clients and projects, and everything deleted or exported. Nobody can edit it. Newest 200.</p>
      {!data ? (
        <Loading error={error} />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What</th>
              </tr>
            </thead>
            <tbody>
              {data.map((entry) => (
                <tr key={entry.id}>
                  <td className="nowrap">{new Date(entry.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td data-label="Who">{nameOf(entry.by)}</td>
                  <td data-label="What">{entry.text}</td>
                </tr>
              ))}
              {!data.length && (
                <tr>
                  <td colSpan={3}>Nothing yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
