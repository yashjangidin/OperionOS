import { BellOff, Check, CheckCheck, Plus, Search, Users } from "lucide-react";
import { useState } from "react";
import { changeItem, markChatRead, saveItem, savePrefs } from "../services/workspace";
import { turnAlerts, useAlertState } from "./alerts";
import { useApp } from "./AppContext";
import { ChatRoom } from "./ChatRoom";
import { DIRECT, lastRead, unreadIn, whenShort } from "./chats";
import { PeoplePick, useTeam } from "./pickers";
import { go, routeHash } from "./route";
import type { Channel } from "./types";
import { Avatar, Menu, Modal, PageHead, toneOf, useSubmit } from "./ui";
import { field, firstName, newId } from "./utils";

export default function Chat({ id }: { id: string }) {
  const { who, user, channels, prefs, nameOf, lookup, run } = useApp();
  const team = useTeam();
  const [dialog, setDialog] = useState<Channel | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<"All" | "Unread" | "Groups">("All");
  const current = channels.find((channel) => channel.id === id);
  const desktop = useAlertState();
  const alerting = desktop === "on" && prefs.chatAlerts !== false;
  const switchAlerts = () => {
    if (!alerting && (desktop === "blocked" || desktop === "missing")) return go({ page: "settings" }); // explains why
    run(savePrefs(who, { chatAlerts: !alerting }), alerting ? "Chat notifications are off." : "Chat notifications are on.");
    if (!alerting && desktop === "off") void turnAlerts(true);
  };
  const other = (channel: Channel) => channel.memberIds.find((person) => person !== user.id) ?? user.id;
  const nameFor = (channel: Channel) => (channel.name === DIRECT ? nameOf(other(channel)) : channel.name);
  const others = (channel: Channel) => team.filter((person) => person.id !== user.id && channel.memberIds.includes(person.id)).map((person) => person.id);
  const unread = (channel: Channel) => unreadIn(channel, user.id, prefs.readAt?.[channel.id]);
  const fits = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  // A chat someone opened with you but never wrote in stays theirs.
  const mine = channels.filter((channel) => channel.name !== DIRECT || channel.count !== 0 || channel.by === user.id).sort((a, b) => b.lastAt - a.lastAt);
  const shown = mine.filter((channel) => fits(nameFor(channel)) && (show === "All" || (show === "Unread" ? unread(channel) > 0 || channel.id === id : channel.name !== DIRECT)));
  const known = new Set(channels.filter((channel) => mine.includes(channel) && channel.name === DIRECT).map(other));
  const people = show === "All" ? team.filter((person) => person.id !== user.id && !known.has(person.id) && fits(person.name)) : [];
  const start = (personId: string) => {
    const old = channels.find((channel) => channel.name === DIRECT && other(channel) === personId);
    if (old) return go({ page: "chat", id: old.id });
    const channel: Channel = { id: newId(), name: DIRECT, open: false, memberIds: [user.id, personId], by: user.id, lastAt: Date.now(), lastBy: user.id, createdAt: Date.now(), count: 0 };
    return run(saveItem(who, "channels", channel).then(() => go({ page: "chat", id: channel.id })));
  };
  const line = (channel: Channel) => {
    const count = unread(channel);
    const own = channel.lastBy === user.id;
    const Ticks = lastRead(channel, others(channel)) ? CheckCheck : Check;
    return (
      <a className={`chat-link ${channel.id === id ? "active" : ""} ${count ? "unread" : ""}`} href={routeHash({ page: "chat", id: channel.id })} key={channel.id}>
        <ChatFace channel={channel} person={channel.name === DIRECT ? other(channel) : ""} />
        <span>
          <strong>
            {nameFor(channel)}
            {prefs.muted?.includes(channel.id) && <BellOff size={13} aria-label="Muted" />}
          </strong>
          <small>
            {channel.lastText ? (
              <>
                {own ? <Ticks size={15} className={Ticks === CheckCheck ? "read" : ""} /> : channel.name !== DIRECT && `${firstName(nameOf(channel.lastBy))}: `}
                {channel.lastText}
              </>
            ) : channel.name === DIRECT ? (
              lookup.get(other(channel))?.designation
            ) : (
              "Group"
            )}
          </small>
        </span>
        <span>
          <time>{whenShort(channel.lastAt)}</time>
          {count > 0 && <b aria-label={`${count} new`}>{count > 99 ? "99+" : count}</b>}
        </span>
      </a>
    );
  };
  return (
    <div className={`chat ${current ? "has-room" : ""}`}>
      <aside className="card chat-list">
        <div className="dash-head">
          <h3>Chats</h3>
          <button className="icon-button" type="button" aria-label="New group" title="New group" onClick={() => setDialog("new")}>
            <Plus size={18} />
          </button>
          <Menu label="Chat options">
            <button type="button" onClick={() => run(Promise.all(mine.filter(unread).map((channel) => markChatRead(who, channel, Math.max(Date.now(), channel.lastAt)))), "All chats are read.")}>
              Mark all as read
            </button>
            <button type="button" onClick={switchAlerts}>
              {alerting ? "Turn chat notifications off" : "Turn chat notifications on"}
            </button>
          </Menu>
        </div>
        <label className="chat-search">
          <Search size={16} />
          <input type="search" placeholder="Search a person or group" aria-label="Search a person or group" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="chat-filter" role="group" aria-label="Show">
          {(["All", "Unread", "Groups"] as const).map((item) => (
            <button type="button" aria-pressed={show === item} key={item} onClick={() => setShow(item)}>
              {item}
            </button>
          ))}
        </div>
        <nav aria-label="Chats">
          {shown.map(line)}
          {people.map((person) => (
            <button className="chat-link" type="button" key={person.id} onClick={() => start(person.id)}>
              <Avatar person={person} className="person-avatar" />
              <span>
                <strong>{person.name}</strong>
                <small>Write the first message</small>
              </span>
            </button>
          ))}
          {!shown.length && !people.length && <p className="muted">{show === "Unread" && !query ? "All read." : "Nobody found."}</p>}
        </nav>
      </aside>
      {current ? (
        <ChatRoom channel={current} name={nameFor(current)} face={<ChatFace channel={current} person={current.name === DIRECT ? other(current) : ""} />} onSettings={() => setDialog(current)} key={current.id} />
      ) : (
        <section className="card chat-empty">
          <PageHead title="Chat" note={id ? "This chat is closed to you, or it does not exist any more." : "Pick a person or a group. Any message can become a task."} />
        </section>
      )}
      {dialog && <GroupDialog channel={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function ChatFace({ channel, person }: { channel: Channel; person: string }) {
  const { lookup } = useApp();
  if (person) return <Avatar person={lookup.get(person)} className="person-avatar" />;
  return (
    <span className={`person-avatar tone-${toneOf(channel.id)}`}>
      <Users size={18} />
    </span>
  );
}

function GroupDialog({ channel, onClose }: { channel?: Channel; onClose: () => void }) {
  const { who, user, projects } = useApp();
  const [memberIds, setMemberIds] = useState(channel?.memberIds ?? [user.id]);
  const [open, setOpen] = useState(channel?.open ?? false);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name || name === DIRECT) throw new Error("Add a name.");
    if (channel) await changeItem(who, "channels", channel.id, { name, memberIds });
    else {
      const id = newId();
      const projectId = field(form, "projectId");
      await saveItem(who, "channels", { id, name, open, memberIds: [...new Set([user.id, ...memberIds])], by: user.id, lastAt: Date.now(), lastBy: user.id, createdAt: Date.now(), count: 0, ...(projectId ? { projectId } : {}) } as Channel);
      go({ page: "chat", id });
    }
    onClose();
  }, "Could not save the group.");
  return (
    <Modal title={channel ? "Name and people" : "New group"} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Group name" aria-label="Group name" defaultValue={channel?.name} maxLength={80} required />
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
          <span>{open ? "People told about new messages" : "People in this group"}</span>
          <div className="field-button">
            <PeoplePick label="Group members" ids={memberIds} onChange={setMemberIds} />
          </div>
        </div>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save group
        </button>
      </form>
    </Modal>
  );
}
