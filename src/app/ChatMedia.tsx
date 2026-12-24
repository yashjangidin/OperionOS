// Photos and voice messages of the chat: made small before sending, loaded only when someone looks at them.
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadChatFile } from "../services/workspace";
import { useApp } from "./AppContext";
import { KEEP_DAYS, length } from "./chats";
import type { Media } from "./types";
import { errorText, newId } from "./utils";

export type Attachment = { media: Media; url: string };
const MAX_BYTES = 290_000; // as text a third more, which firestore.rules allow just so
export const MAX_SECONDS = 120;

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(blob);
  });

export async function readPhoto(file: File): Promise<Attachment> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error("This picture does not open here. Use a JPG or PNG.");
  });
  const scale = Math.min(1, 1280 / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff"; // JPG has no see-through parts
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  let blob: Blob | null = null;
  for (const quality of [0.72, 0.55, 0.38, 0.2]) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= 150_000) break;
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error("This picture is too big for the chat. Put it on a task.");
  return { media: { id: newId(), kind: "image", w: canvas.width, h: canvas.height }, url: await dataUrl(blob) };
}

// Pressing the microphone starts it; `stop` gives the sound back, `cancel` throws it away.
export function useRecorder() {
  const [seconds, setSeconds] = useState<number | null>(null);
  const running = useRef<{ recorder: MediaRecorder; chunks: Blob[]; since: number } | null>(null);
  useEffect(() => {
    if (seconds === null) return undefined;
    const timer = window.setInterval(() => {
      const since = running.current?.since ?? Date.now();
      const now = Math.min(MAX_SECONDS, (Date.now() - since) / 1000);
      setSeconds(now);
      if (now >= MAX_SECONDS && running.current?.recorder.state === "recording") running.current.recorder.pause();
    }, 250);
    return () => window.clearInterval(timer);
  }, [seconds === null]);
  const end = () => {
    const last = running.current;
    running.current = null;
    setSeconds(null);
    last?.recorder.stream.getTracks().forEach((track) => track.stop()); // the browser's red dot goes out
    return last;
  };
  useEffect(() => () => void end(), []); // leaving the chat stops the microphone
  return {
    seconds,
    start: async () => {
      if (!navigator.mediaDevices || !("MediaRecorder" in window)) throw new Error("This browser cannot record sound.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
        throw new Error("The microphone is blocked. Click the icon left of the web address and allow it.");
      });
      const kind = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, { ...(kind ? { mimeType: kind } : {}), audioBitsPerSecond: 16_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.start();
      running.current = { recorder, chunks, since: Date.now() };
      setSeconds(0);
    },
    cancel: () => void end(),
    stop: async (): Promise<Attachment> => {
      const now = running.current;
      if (!now) throw new Error("Nothing was recorded.");
      const time = Math.min(MAX_SECONDS, (Date.now() - now.since) / 1000);
      await new Promise((resolve) => {
        now.recorder.onstop = resolve;
        now.recorder.stop();
      });
      end();
      const blob = new Blob(now.chunks, { type: (now.recorder.mimeType || "audio/webm").split(";")[0] });
      if (time < 0.7 || !blob.size) throw new Error("Too short. Press the microphone, speak, then send.");
      if (blob.size > MAX_BYTES) throw new Error("This recording is too long. Send it in two parts.");
      return { media: { id: newId(), kind: "audio", seconds: Math.round(time) || 1 }, url: await dataUrl(blob) };
    },
  };
}

// Each file is fetched once per visit, and forgotten when someone else signs in.
const loaded = new Map<string, Promise<string | null>>();
let loadedFor = "";
function useFile(channelId: string, id: string, wanted: boolean) {
  const { who } = useApp();
  const [url, setUrl] = useState<string | null | undefined>(undefined); // null = removed
  const [error, setError] = useState("");
  useEffect(() => {
    if (!wanted) return undefined;
    let here = true;
    if (loadedFor !== who.id) loaded.clear();
    loadedFor = who.id;
    const file = loaded.get(id) ?? loadChatFile(who, channelId, id);
    loaded.set(id, file);
    file.then(
      (value) => here && setUrl(value),
      (reason) => {
        loaded.delete(id);
        if (here) setError(errorText(reason, "Could not load this."));
      },
    );
    return () => {
      here = false;
    };
  }, [wanted, id, channelId, who]);
  return { url, error };
}
const GONE = `Removed after ${KEEP_DAYS} days`;

export function Photo({ channelId, media, onOpen }: { channelId: string; media: Media; onOpen: (url: string) => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  const { url, error } = useFile(channelId, media.id, near);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "300px" });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  // The space is kept from the start, so the messages do not jump when the picture arrives.
  return (
    <button className="chat-photo" type="button" ref={box} disabled={!url} style={{ aspectRatio: `${media.w || 4} / ${media.h || 3}`, width: Math.min(300, ((media.w || 4) / (media.h || 3)) * 320) }} onClick={() => url && onOpen(url)}>
      {url ? <img src={url} alt="Photo, open it large" /> : <span>{error || (url === null ? GONE : "Loading")}</span>}
    </button>
  );
}

export function Voice({ channelId, media }: { channelId: string; media: Media }) {
  const [wanted, setWanted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const { url, error } = useFile(channelId, media.id, wanted);
  const sound = useRef<HTMLAudioElement>(null);
  const total = media.seconds || 1;
  const press = () => {
    if (!wanted) return setWanted(true);
    if (sound.current?.paused) void sound.current.play().catch(() => setPlaying(false));
    else sound.current?.pause();
  };
  return (
    <div className="chat-voice">
      <button type="button" aria-label={playing ? "Pause" : "Play voice message"} onClick={press}>
        {playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <input
        type="range"
        aria-label="Position"
        min={0}
        max={total}
        step={0.1}
        value={Math.min(at, total)}
        style={{ "--done": `${Math.min(100, (at / total) * 100)}%` } as React.CSSProperties}
        onChange={(event) => {
          setAt(+event.target.value);
          if (sound.current) sound.current.currentTime = +event.target.value;
        }}
      />
      <small>{error || (url === null ? GONE : length(playing || at ? at : total))}</small>
      {url && (
        <audio
          ref={sound}
          src={url}
          autoPlay
          onPlay={() => {
            document.querySelectorAll<HTMLAudioElement>(".chat-voice audio").forEach((other) => other !== sound.current && other.pause()); // one at a time
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setAt(0);
          }}
        />
      )}
    </div>
  );
}
