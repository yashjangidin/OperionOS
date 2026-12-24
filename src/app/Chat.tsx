import { Hash, Lock, Plus, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { changeItem, changeMessage, deleteChannel, deleteMessage, saveItem, savePrefs, sendMessage, watchMessages } from "../services/workspace";
import { useApp } from "./AppContext";
import { PeoplePick, useTeam } from "./pickers";
import { go, routeHash } from "./route";
import type { Channel, Message } from "./types";
import { Avatar, Loading, Menu, Modal, PageHead, Reactions, RichEditor, RichText, useSubmit, useWatch } from "./ui";
import { field, formatDate, isoDay, newId, today } from "./utils";
import { mentioned } from "./work";

const DIRECT = "dm"; // two people; shown under the other one's name

export default function Chat({ id }: { id: string }) {
  const { who, user, channels, prefs, nameOf, lookup, run } = useApp();
  const team = useTeam();
  const [adding, setAdding] = useState(false);
  const current = channels.find((channel) => channel.id === id);
  const other = (channel: Channel) => channel.memberIds.find((person) => person !== user.id) ?? user.id;
  const nameFor = (channel: Channel) => (channel.name === DIRECT ? nameOf(other(channel)) : channel.name);
  const unread = (channel: Channel) => channel.lastBy !== user.id && channel.lastAt > (prefs.readAt?.[channel.id] ?? 0);
  const newest = (list: Channel[]) => [...list].sort((a, b) => b.lastAt - a.lastAt);
  const groups = newest(channels.filter((channel) => channel.name !== DIRECT));
  const direct = newest(channels.filter((channel) => channel.name === DIRECT));
  const start = (personId: string) => {
    const known = direct.find((channel) => other(channel) === personId);
    if (known) return go({ page: "chat", id: known.id });
    const channel: Channel = { id: newId(), name: DIRECT, open: false, memberIds: [...new Set([user.id, personId])], by: user.id, lastAt: Date.now(), lastBy: user.id, createdAt: Date.now() };
    return run(saveItem(who, "channels", channel).then(() => go({ page: "chat", id: channel.id })));
  };
  const line = (channel: Channel) => (
    <a className={`chat-link ${channel.id === id ? "active" : ""} ${unread(channel) ? "unread" : ""}`} href={routeHash({ page: "chat", id: channel.id })} key={channel.id}>
      {channel.name === DIRECT ? <Avatar person={lookup.get(other(channel))} /> : channel.open ? <Hash size={16} /> : <Lock size={15} />}
      <span>{nameFor(channel)}</span>
      {unread(channel) && <i aria-label="New messages" />}
    </a>
  );
  return (
    <div className={`chat ${current ? "has-room" : ""}`}>
      <aside className="card chat-list">
        <div className="dash-head">
          <h3>Channels</h3>
          <button className="icon-button" type="button" aria-label="New channel" title="New channel" onClick={() => setAdding(true)}>
            <Plus size={17} />
          </button>
        </div>
        {groups.map(line)}
        {!groups.length && <p className="muted">No channels yet.</p>}
        <h3>Direct messages</h3>
        {direct.map(line)}
        <select aria-label="Write to someone" value="" onChange={(event) => start(event.target.value)}>
          <option value="" disabled>
            Write to someone
          </option>
          {team
            .filter((person) => person.id !== user.id)
            .map((person) => (
              <option value={person.id} key={person.id}>
                {person.name}
              </option>
            ))}
        </select>
      </aside>
      {current ? (
        <Room channel={current} name={nameFor(current)} key={current.id} />
      ) : (
        <section className="chat-empty">
          <PageHead title="Chat" note={id ? "This channel is closed to you, or it does not exist any more." : "Talk to the team without leaving the work."} />
        </section>
      )}
      {adding && <ChannelDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function ChannelDialog({ channel, onClose }: { channel?: Channel; onClose: () => void }) {
  const { who, user, projects } = useApp();
  const [memberIds, setMemberIds] = useState(channel?.memberIds ?? [user.id]);
  const [open, setOpen] = useState(channel?.open ?? true);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name || name === DIRECT) throw new Error("Add a name.");
    if (channel) await changeItem(who, "channels", channel.id, { name, memberIds });
    else {
      const id = newId();
      const projectId = field(form, "projectId");
      await saveItem(who, "channels", { id, name, open, memberIds: [...new Set([user.id, ...memberIds])], by: user.id, lastAt: Date.now(), lastBy: user.id, createdAt: Date.now(), ...(projectId ? { projectId } : {}) } as Channel);
      go({ page: "chat", id });
    }
    onClose();
  }, "Could not save the channel.");
  return (
    <Modal title={channel ? "Channel settings" : "New channel"} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Channel name" aria-label="Channel name" defaultValue={channel?.name} maxLength={80} required />
        {!channel && (
          <>
            <label className="check">
              <input type="checkbox" checked={open} onChange={(event) => setOpen(event.target.checked)} />
              Everyone in the team can read and write
            </label>
            <label>
              About a project
              <select name="projectId" defaultValue="">
                <option value="">No project</option>
                {projects.filter((project) => !project.archived).map((project) => (
                  <option value={project.id} key={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="field-block">
          <span>{open ? "People told about new messages" : "People in this channel"}</span>
          <div className="field-button">
            <PeoplePick label="Channel members" ids={memberIds} onChange={setMemberIds} />
          </div>
        </div>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save channel
        </button>
      </form>
    </Modal>
  );
}

function Room({ channel, name }: { channel: Channel; name: string }) {
  const { who, user, owner, manager, prefs, projects, lookup, nameOf, open, confirm, run } = useApp();
  const team = useTeam();
  const [count, setCount] = useState(100);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState("");
  const [settings, setSettings] = useState(false);
  const { data, error } = useWatch<Message[]>((onData, onError) => watchMessages(who.ws, channel.id, count, onData, onError), `${channel.id}/${count}`);
  const end = useRef<HTMLDivElement>(null);
  const last = data?.[data.length - 1];
  const direct = channel.name === DIRECT;
  const readers = team.filter((person) => person.id !== user.id && (channel.open || channel.memberIds.includes(person.id)));
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [last?.id]);
  const seen = prefs.readAt?.[channel.id] ?? 0;
  useEffect(() => {
    if (channel.lastAt > seen && channel.lastBy !== user.id && document.visibilityState === "visible") savePrefs(who, { readAt: { [channel.id]: Date.now() } }).catch((reason: unknown) => console.warn("Could not mark the chat as read.", reason));
  }, [channel.lastAt, channel.lastBy, channel.id, seen, user.id, who]);
  const { busy, error: sendError, onSubmit } = useSubmit(async (form, element) => {
    const text = field(form, "text");
    if (!text) return;
    await sendMessage(who, channel, text, direct ? readers.map((person) => person.id) : mentioned(text, readers), replyTo?.id);
    element.reset();
    setReplyTo(null);
  }, "Could not send the message.");
  const project = projects.find((item) => item.id === channel.projectId);
  const mayDelete = channel.by === user.id || owner;
  return (
    <section className="card chat-room">
      <div className="dash-head">
        <h3>
          <a className="phone-only" href={routeHash({ page: "chat" })} aria-label="All channels">
            ‹
          </a>{" "}
          {name} {project && <a href={routeHash({ page: "project", id: project.id })}>{project.name}</a>}
        </h3>
        {(!direct || mayDelete) && (
          <Menu label="Channel actions">
            {!direct && (
              <button type="button" onClick={() => setSettings(true)}>
                Name and people
              </button>
            )}
            {mayDelete && (
              <button
                className="delete-project-button"
                type="button"
                onClick={() =>
                  confirm("Delete channel", `Delete ${name} with every message in it, for everyone? This cannot be undone.`, () => {
                    go({ page: "chat" });
                    run(deleteChannel(who, channel.id), "Channel deleted.");
                  })
                }
              >
                Delete channel
              </button>
            )}
          </Menu>
        )}
      </div>
      {data ? (
        <div className="chat-messages">
          {data.length >= count && (
            <button className="link-button" type="button" onClick={() => setCount((value) => value * 3)}>
              Load older messages
            </button>
          )}
          {!data.length && <p className="muted">Say hello.</p>}
          {data.map((message, index) => {
            const before = data[index - 1];
            const day = isoDay(new Date(message.createdAt));
            const newDay = !before || isoDay(new Date(before.createdAt)) !== day;
            const same = !newDay && before.by === message.by && message.createdAt - before.createdAt < 300_000 && !message.replyTo;
            const source = data.find((item) => item.id === message.replyTo);
            return (
              <div key={message.id}>
                {newDay && <p className="chat-day">{day === today() ? "Today" : formatDate(day)}</p>}
                <article className={`chat-message ${same ? "same" : ""}`}>
                  {same ? <span /> : <Avatar person={lookup.get(message.by)} className="person-avatar" />}
                  <div>
                    {!same && (
                      <>
                        <strong>{nameOf(message.by)}</strong> <small>{new Date(message.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</small>
                      </>
                    )}
                    {message.replyTo && <blockquote>{source ? `${nameOf(source.by)}: ${source.text.slice(0, 160)}` : "An older message"}</blockquote>}
                    {editing === message.id ? <EditMessage channelId={channel.id} message={message} onDone={() => setEditing("")} /> : <RichText text={message.text} />}
                    {message.edited && <small>edited</small>}
                    <span className="page-actions comment-actions">
                      <Reactions reactions={message.reactions} me={user.id} nameOf={nameOf} onChange={(reactions) => run(changeMessage(who, channel.id, message.id, { reactions }))} />
                      <button className="link-button" type="button" onClick={() => setReplyTo(message)}>
                        Reply
                      </button>
                      <button className="link-button" type="button" onClick={() => open({ kind: "task", projectId: manager ? channel.projectId : null, title: message.text.split("\n")[0].slice(0, 200) })}>
                        Make a task
                      </button>
                      {message.by === user.id && (
                        <button className="link-button" type="button" onClick={() => setEditing(message.id)}>
                          Edit
                        </button>
                      )}
                      {(message.by === user.id || mayDelete) && (
                        <button className="link-button" type="button" onClick={() => confirm("Delete message", "Delete this message for everyone?", () => run(deleteMessage(who, channel.id, message.id)))}>
                          Delete
                        </button>
                      )}
                    </span>
                  </div>
                </article>
              </div>
            );
          })}
          <div ref={end} />
        </div>
      ) : (
        <Loading error={error} />
      )}
      <form
        className="chat-write"
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !(event.target instanceof HTMLTextAreaElement)) return;
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }}
      >
        {replyTo && (
          <p className="muted">
            Replying to {nameOf(replyTo.by)}.{" "}
            <button className="link-button" type="button" onClick={() => setReplyTo(null)}>
              Cancel
            </button>
          </p>
        )}
        <RichEditor name="text" placeholder={`Write to ${name}. Enter sends, Shift + Enter makes a new line`} rows={2} maxLength={5000} required people={readers} />
        {sendError}
        <button className="primary-button" type="submit" disabled={busy}>
          <Send size={15} />
          Send
        </button>
      </form>
      {settings && <ChannelDialog channel={channel} onClose={() => setSettings(false)} />}
    </section>
  );
}

function EditMessage({ channelId, message, onDone }: { channelId: string; message: Message; onDone: () => void }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const text = field(form, "text");
    if (!text) throw new Error("Write something, or delete the message.");
    await changeMessage(who, channelId, message.id, { text, edited: true });
    onDone();
  }, "Could not save the message.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <textarea name="text" aria-label="Edit message" defaultValue={message.text} rows={2} maxLength={5000} required />
      {error}
      <div className="page-actions">
        <button className="secondary-button" type="submit" disabled={busy}>
          Save
        </button>
        <button className="link-button" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
