// Chat without the screen: what is unread, who has read what, and the short texts of the chat list.
import { plainText } from "./richText.ts";
import type { Channel, Message } from "./types.ts";
import { formatDate, isoDay } from "./utils.ts";

export const DIRECT = "dm"; // the name of a chat between two people; shown under the other one's name
export const KEEP_DAYS = 90; // photos and voice messages; firestore.rules know the same number

// `readAt` = where the person was before chats counted their messages.
export function unreadIn(channel: Channel, userId: string, readAt = 0) {
  if (channel.count === 0) return 0;
  const mark = channel.read?.[userId];
  if (mark) return Math.max(0, (channel.count ?? 0) - mark.n);
  return channel.lastBy !== userId && channel.lastAt > readAt ? Math.max(1, channel.count ?? 0) : 0;
}

export const readersOf = (channel: Channel, message: Message, people: string[]) => people.filter((id) => id !== message.by && (channel.read?.[id]?.at ?? 0) >= message.createdAt);

export const lastRead = (channel: Channel, others: string[]) => !!channel.count && others.length > 0 && others.every((id) => (channel.read?.[id]?.n ?? 0) >= channel.count!);

export function preview({ text, media }: Pick<Message, "text" | "media">) {
  const words = plainText(text);
  const kind = media?.kind === "image" ? "📷 " : media ? "🎤 " : "";
  return (kind + (words || (media?.kind === "image" ? "Photo" : media ? "Voice message" : ""))).slice(0, 120);
}

export const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export function dayName(at: number, now = Date.now()) {
  const day = isoDay(new Date(at));
  const back = (days: number) => isoDay(new Date(new Date(now).setDate(new Date(now).getDate() - days)));
  if (day === back(0)) return "Today";
  if (day === back(1)) return "Yesterday";
  return day > back(7) && day < back(0) ? new Date(at).toLocaleDateString("en-IN", { weekday: "long" }) : formatDate(day);
}
export const whenShort = (at: number, now = Date.now()) => (dayName(at, now) === "Today" ? clock(at) : dayName(at, now));
export const length = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
