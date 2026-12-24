import { ArrowDown, ArrowLeft, Check, CheckCheck, Image, Mic, Send, Smile, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { changeMessage, deleteChannel, deleteMessage, markChatRead, savePrefs, sendMessage, setLastText, watchMessages } from "../services/workspace";
import { useApp } from "./AppContext";
import { type Attachment, MAX_SECONDS, Photo, readPhoto, useRecorder, Voice } from "./ChatMedia";
import { clock, dayName, DIRECT, KEEP_DAYS, length, preview, readersOf, unreadIn } from "./chats";
import { useTeam } from "./pickers";
import { go, routeHash } from "./route";
import type { Channel, Message } from "./types";
import { Avatar, EMOJI, Loading, Menu, Modal, react, RichEditor, RichText, useSubmit, useWatch } from "./ui";
import { errorText, field, firstName } from "./utils";
import { mentioned } from "./work";

const FACES = "😀 😂 😊 😍 😎 🤔 😅 😢 😮 😡 👍 👎 👏 🙏 💪 🤝 👋 ✌️ ❤️ 🔥 🎉 ⭐ ✅ ❌ ⏰ 📌 💡 📞 💰 🚀".split(" ");

function useVisible() {
  const [visible, setVisible] = useState(document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

export function ChatRoom({ channel, name, face, onSettings }: { channel: Channel; name: string; face: ReactNode; onSettings: () => void }) {
  const { who, user, owner, manager, prefs, projects, lookup, nameOf, open, confirm, run } = useApp();
  const team = useTeam();
  const [count, setCount] = useState(100);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState("");
  const [large, setLarge] = useState("");
  const [below, setBelow] = useState(false); // scrolled up
  const [openedAt] = useState(Date.now);
  const { data, error } = useWatch<Message[]>((onData, onError) => watchMessages(who.ws, channel.id, count, onData, onError), `${channel.id}/${count}`);
  const box = useRef<HTMLDivElement>(null);
  const last = data?.[data.length - 1];
  const direct = channel.name === DIRECT;
  const readers = team.filter((person) => person.id !== user.id && (channel.open || channel.memberIds.includes(person.id)));
  const watching = readers.filter((person) => channel.memberIds.includes(person.id)).map((person) => person.id);
  const mark = channel.read?.[user.id];
  const newCount = unreadIn(channel, user.id, prefs.readAt?.[channel.id]);

  // Where the unread part starts, as it was when the chat was opened.
  const [entered] = useState({ at: mark?.at ?? prefs.readAt?.[channel.id] ?? 0, count: newCount });
  const firstNew = entered.count ? data?.find((message) => message.createdAt > entered.at && message.by !== user.id)?.id : undefined;

  const drawn = useRef("");
  const keep = useRef("");
  useLayoutEffect(() => {
    if (!box.current || !last) return;
    if (keep.current) document.getElementById(`m-${keep.current}`)?.scrollIntoView();
    else if (firstNew && last.by !== user.id && Date.now() - openedAt < 1500) box.current.querySelector(".chat-new")?.scrollIntoView({ block: "center" }); // the messages can come in two parts
    else if (!drawn.current || !below || (drawn.current !== last.id && last.by === user.id)) box.current.scrollTop = box.current.scrollHeight;
    keep.current = "";
    drawn.current = last.id;
  }, [last?.id, data?.length]);

  // One mark for a burst of messages, and only while someone is really looking.
  const visible = useVisible();
  const toMark = !!last && visible && (newCount > 0 || (last.by !== user.id && (mark?.at ?? 0) < last.createdAt));
  useEffect(() => {
    if (!toMark || !last) return undefined;
    const timer = window.setTimeout(() => markChatRead(who, channel, last.createdAt).catch((reason: unknown) => console.warn("Could not mark the chat as read.", reason)), 800);
    return () => window.clearTimeout(timer);
  }, [toMark, last?.id, channel.count]);

  const project = projects.find((item) => item.id === channel.projectId);
  const mayDelete = channel.by === user.id || owner;
  const muted = prefs.muted?.includes(channel.id);
  const bubble = (message: Message, index: number, all: Message[]) => {
    const before = all[index - 1];
    const day = dayName(message.createdAt);
    const newDay = !before || dayName(before.createdAt) !== day;
    const same = !newDay && before.by === message.by && message.id !== firstNew;
    const own = message.by === user.id;
    const source = all.find((item) => item.id === message.replyTo);
    const seenBy = own ? readersOf(channel, message, watching) : [];
    const Ticks = watching.length && seenBy.length === watching.length ? CheckCheck : Check;
    const reactions = Object.entries(message.reactions ?? {}).filter(([, people]) => people.length);
    const change = (emoji: string) => run(changeMessage(who, channel.id, message.id, { reactions: react(message.reactions, emoji, user.id) }));
    return (
      <div id={`m-${message.id}`} key={message.id}>
        {newDay && <p className="chat-day">{day}</p>}
        {message.id === firstNew && <p className="chat-new">New messages</p>}
        <article className={`bubble-row ${own ? "own" : ""} ${same ? "same" : ""}`}>
          {!own && !direct && (same ? <i /> : <Avatar person={lookup.get(message.by)} className="person-avatar" />)}
          <div className={`bubble ${message.media?.kind === "image" ? "with-photo" : ""}`}>
            {!own && !direct && !same && <strong className="bubble-name">{nameOf(message.by)}</strong>}
            {message.replyTo && (
              <button className="bubble-quote" type="button" onClick={() => document.getElementById(`m-${message.replyTo}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}>
                <strong>{source ? (source.by === user.id ? "You" : nameOf(source.by)) : "An older message"}</strong>
                {source && <span>{preview(source)}</span>}
              </button>
            )}
            {message.media?.kind === "image" && <Photo channelId={channel.id} media={message.media} onOpen={setLarge} />}
            {message.media?.kind === "audio" && <Voice channelId={channel.id} media={message.media} />}
            {editing === message.id ? (
              <EditMessage channelId={channel.id} message={message} onDone={() => setEditing("")} onSaved={(text) => message.id === last?.id && setLastText(who, channel.id, preview({ text, media: message.media }))} />
            ) : (
              message.text && <RichText text={message.text} />
            )}
            <small className="bubble-time">
              {message.edited && "edited "}
              {clock(message.createdAt)}
              {own && (
                <span title={seenBy.length ? `Read by ${seenBy.map(nameOf).join(", ")}` : "Sent"} aria-label={Ticks === CheckCheck ? "Read" : "Sent"} role="img">
                  <Ticks size={16} className={Ticks === CheckCheck ? "read" : ""} />
                </span>
              )}
            </small>
            {reactions.length > 0 && (
              <span className="bubble-reactions">
                {reactions.map(([emoji, people]) => (
                  <button type="button" className={people.includes(user.id) ? "mine" : ""} title={people.map(nameOf).join(", ")} aria-label={`${emoji} ${people.map(nameOf).join(", ")}`} key={emoji} onClick={() => change(emoji)}>
                    {emoji}
                    {people.length > 1 && ` ${people.length}`}
                  </button>
                ))}
              </span>
            )}
            <Menu label="Message actions" className="bubble-menu">
              <span className="bubble-faces">
                {EMOJI.map((emoji) => (
                  <button type="button" aria-label={`React ${emoji}`} key={emoji} onClick={() => change(emoji)}>
                    {emoji}
                  </button>
                ))}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(message);
                  document.querySelector<HTMLElement>(".chat-write textarea")?.focus();
                }}
              >
                Reply
              </button>
              <button type="button" onClick={() => open({ kind: "task", projectId: manager ? channel.projectId : null, title: preview(message).slice(0, 200) })}>
                Make a task
              </button>
              {message.text && (
                <button type="button" onClick={() => run(navigator.clipboard.writeText(message.text), "Copied.")}>
                  Copy
                </button>
              )}
              {own && message.text && (
                <button type="button" onClick={() => setEditing(message.id)}>
                  Edit
                </button>
              )}
              {(own || mayDelete) && (
                <button
                  className="delete-project-button"
                  type="button"
                  onClick={() =>
                    confirm("Delete message", "Delete this message for everyone?", () =>
                      run(
                        deleteMessage(who, channel.id, message).then(() => {
                          if (message.id === last?.id && (own || mayDelete)) return setLastText(who, channel.id, "Message deleted");
                        }),
                      ),
                    )
                  }
                >
                  Delete
                </button>
              )}
            </Menu>
          </div>
        </article>
      </div>
    );
  };
  return (
    <section className="card chat-room">
      <header>
        <a className="phone-only icon-button" href={routeHash({ page: "chat" })} aria-label="All chats">
          <ArrowLeft size={20} />
        </a>
        {face}
        <div>
          <h3>{name}</h3>
          <small>
            {direct ? lookup.get(watching[0])?.designation : channel.open ? "Everyone in the team" : ["You", ...readers.map((person) => firstName(person.name))].join(", ")}
            {project && (
              <>
                {" · "}
                <a href={routeHash({ page: "project", id: project.id })}>{project.name}</a>
              </>
            )}
          </small>
        </div>
        <Menu label="Chat actions">
          <button type="button" onClick={() => run(savePrefs(who, { muted: muted ? prefs.muted!.filter((id) => id !== channel.id) : [...(prefs.muted ?? []), channel.id] }), muted ? "Notifications of this chat are on." : "Muted. New messages stay quiet.")}>
            {muted ? "Unmute" : "Mute notifications"}
          </button>
          {!direct && (
            <button type="button" onClick={onSettings}>
              Name and people
            </button>
          )}
          {mayDelete && (
            <button
              className="delete-project-button"
              type="button"
              onClick={() =>
                confirm("Delete chat", `Delete ${name} with every message in it, for everyone? This cannot be undone.`, () => {
                  go({ page: "chat" });
                  run(deleteChannel(who, channel.id), "Chat deleted.");
                })
              }
            >
              Delete chat
            </button>
          )}
        </Menu>
      </header>
      {data ? (
        <div className="chat-messages" ref={box} onScroll={({ currentTarget: at }) => setBelow(at.scrollHeight - at.scrollTop - at.clientHeight > 140)}>
          {data.length >= count && (
            <button
              className="link-button"
              type="button"
              onClick={() => {
                keep.current = data[0].id;
                setCount((value) => value * 3);
              }}
            >
              Load older messages
            </button>
          )}
          {!data.length && <p className="chat-day">Say hello to {direct ? firstName(name) : "the group"}</p>}
          {data.map(bubble)}
        </div>
      ) : (
        <div className="chat-messages">
          <Loading error={error} />
        </div>
      )}
      {below && (
        <button className="chat-down icon-button" type="button" aria-label="To the newest message" onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" })}>
          <ArrowDown size={18} />
        </button>
      )}
      {direct && !readers.length ? (
        <p className="muted">{name} is not in the team now, so new messages would not arrive.</p>
      ) : (
        <Composer channel={channel} readers={readers} seen={last?.createdAt ?? 0} replyTo={replyTo} onReply={setReplyTo} />
      )}
      {large && (
        <Modal title="Photo" onClose={() => setLarge("")}>
          <img className="chat-large" src={large} alt="" />
          <a className="secondary-button" href={large} download="photo.jpg">
            Download
          </a>
        </Modal>
      )}
    </section>
  );
}

function Composer({ channel, readers, seen, replyTo, onReply }: { channel: Channel; readers: { id: string; name: string }[]; seen: number; replyTo: Message | null; onReply: (message: Message | null) => void }) {
  const { who, user, nameOf } = useApp();
  const [typed, setTyped] = useState(false);
  const [faces, setFaces] = useState(false);
  const [photo, setPhoto] = useState<Attachment | null>(null);
  const [problem, setProblem] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve()); // one after the other, or quick messages change places
  const voice = useRecorder();
  const recording = voice.seconds !== null;
  const attempt = (work: Promise<unknown>) => {
    setProblem("");
    work.catch((reason: unknown) => setProblem(errorText(reason, "Could not send the message.")));
  };
  const pick = (file?: File) => file && attempt(readPhoto(file).then(setPhoto));
  // The box is free again at once, so the next message can be typed while this one travels. A failed one comes back.
  const send = async () => {
    const area = form.current?.querySelector("textarea");
    const text = area?.value.trim() ?? "";
    if (!area || (!text && !photo && !recording)) return;
    if (!navigator.onLine) throw new Error("You are offline. Send it when the connection is back.");
    const reply = replyTo;
    const file = recording ? await voice.stop() : photo;
    if (!recording) area.value = "";
    onReply(null);
    setPhoto(null);
    setTyped(recording && !!text);
    setFaces(false);
    try {
      const words = recording ? "" : text;
      const turn = line.current.then(() => sendMessage(who, channel, words, channel.name === DIRECT ? [] : mentioned(words, readers), seen, reply?.id, file?.media, file?.url));
      line.current = turn.catch(() => undefined);
      await turn;
    } catch (reason) {
      if (!recording) area.value = [text, area.value].filter(Boolean).join("\n");
      setTyped(!!area.value.trim());
      onReply(reply);
      if (file?.media.kind === "image") setPhoto(file);
      throw reason;
    }
  };
  const put = (emoji: string) => {
    const area = form.current?.querySelector("textarea");
    if (!area) return;
    area.setRangeText(emoji, area.selectionStart, area.selectionEnd, "end");
    setTyped(true);
    area.focus();
  };
  return (
    <form
      className="chat-write"
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        attempt(send());
      }}
      onInput={(event) => event.target instanceof HTMLTextAreaElement && setTyped(!!event.target.value.trim())}
      onPaste={(event) => {
        const file = [...event.clipboardData.files].find((item) => item.type.startsWith("image/"));
        if (!file) return;
        event.preventDefault();
        pick(file);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && replyTo) onReply(null);
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !(event.target instanceof HTMLTextAreaElement)) return;
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }}
    >
      {replyTo && (
        <div className="chat-reply">
          <span>
            <strong>{replyTo.by === user.id ? "You" : nameOf(replyTo.by)}</strong>
            {preview(replyTo)}
          </span>
          <button className="icon-button" type="button" aria-label="Do not reply" onClick={() => onReply(null)}>
            <X size={17} />
          </button>
        </div>
      )}
      {photo && (
        <div className="chat-reply">
          <img src={photo.url} alt="Photo to send" />
          <span>
            <strong>Photo</strong>
            Kept for {KEEP_DAYS} days. Put important ones on a task.
          </span>
          <button className="icon-button" type="button" aria-label="Remove photo" onClick={() => setPhoto(null)}>
            <X size={17} />
          </button>
        </div>
      )}
      {faces && (
        <div className="chat-faces">
          {FACES.map((emoji) => (
            <button type="button" aria-label={emoji} key={emoji} onClick={() => put(emoji)}>
              {emoji}
            </button>
          ))}
        </div>
      )}
      {problem && (
        <div className="banner error" role="alert">
          {problem}
        </div>
      )}
      <div className="chat-bar">
        {recording ? (
          <p className="chat-recording" role="status">
            <button className="icon-button" type="button" aria-label="Throw away the recording" onClick={voice.cancel}>
              <Trash2 size={18} />
            </button>
            <i />
            {length(voice.seconds!)}
            <span>{voice.seconds! >= MAX_SECONDS ? "Two minutes is the most. Send it now." : "Recording"}</span>
          </p>
        ) : (
          <>
            <button className="icon-button" type="button" aria-label="Emoji" title="Emoji" aria-expanded={faces} onClick={() => setFaces(!faces)}>
              <Smile size={20} />
            </button>
            <button className="icon-button" type="button" aria-label="Send a photo" title="Send a photo" onClick={() => picker.current?.click()}>
              <Image size={20} />
            </button>
            <input
              type="file"
              hidden
              ref={picker}
              accept="image/*"
              aria-label="Photo"
              onChange={(event) => {
                pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </>
        )}
        <div hidden={recording}>
          <RichEditor name="text" placeholder={photo ? "Add a caption" : "Type a message"} rows={1} maxLength={5000} people={readers} />
        </div>
        {typed || photo || recording ? (
          <button className="chat-send" type="submit" aria-label="Send" title="Send">
            <Send size={19} />
          </button>
        ) : (
          <button className="chat-send" type="button" aria-label="Record a voice message" title="Record a voice message" onClick={() => attempt(voice.start())}>
            <Mic size={19} />
          </button>
        )}
      </div>
    </form>
  );
}

function EditMessage({ channelId, message, onDone, onSaved }: { channelId: string; message: Message; onDone: () => void; onSaved: (text: string) => unknown }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const text = field(form, "text");
    if (!text) throw new Error("Write something, or delete the message.");
    await changeMessage(who, channelId, message.id, { text, edited: true });
    await onSaved(text);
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
