// The mascot: a small hooded figure with an iron mask. Also used by the browser extension.
import { type CSSProperties, type RefObject, useEffect, useRef } from "react";

export type Mood = "calm" | "alert" | "urgent" | "cheer";
const MOUTHS: Record<Mood, string> = { calm: "M32 49.5q4 1 8 0", alert: "M32 49.5h8", urgent: "M32 50.5q4-3 8 0", cheer: "M31 48q5 5 10 0" };

// The eyes follow the pointer: `--look` on the drawing says where to.
export function useLook(ref: RefObject<SVGSVGElement | null>, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    let frame = 0;
    const look = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = ref.current?.getBoundingClientRect();
        if (!box?.width) return;
        const x = event.clientX - box.left - box.width / 2;
        const y = event.clientY - box.top - box.height * 0.55;
        const far = Math.max(60, Math.hypot(x, y));
        ref.current?.style.setProperty("--look", `translate(${((x / far) * 3.2).toFixed(1)}px, ${((y / far) * 2.6).toFixed(1)}px)`);
      });
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", look);
    };
  }, [ref, on]);
}

export function Mascot({ mood, size = 72 }: { mood: Mood; size?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useLook(ref);
  const cheer = mood === "cheer";
  return (
    <svg className={`mascot ${mood}`} ref={ref} width={size} height={size} viewBox="0 0 72 76" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse className="m-shadow" cx="36" cy="73.5" rx="24" ry="2.5" />
      <g className="m-all">
        <path className="m-cape" d="M20 42C10 50 6 61 4 72q5-3 9 1 5-4 10 0h26q5-4 10 0 4-4 9-1C66 61 62 50 52 42Z" />
        <path className="m-coat" d="M23 50h26l4 23H19Z" />
        <path className="m-plate" d="M36 65l3 3.5-3 3.5-3-3.5ZM28 65l3 3.5-3 3.5-3-3.5ZM44 65l3 3.5-3 3.5-3-3.5Z" />
        <path className="m-arm left" d={cheer ? "M16 54q-9-5-8-16" : "M16 54q-5 5-4 12"} />
        <path className="m-arm right" d={cheer ? "M56 54q9-5 8-16" : "M56 54q5 5 4 12"} />
        <path className="m-iron" d="M24 49c-8-1-13 3-14 9l12 3ZM48 49c8-1 13 3 14 9l-12 3Z" />
        <path className="m-hood" d="M36 3C20 7 14 21 14 35c0 8-3 12-6 16 8 6 18 7 28 7s20-1 28-7c-3-4-6-8-6-16C58 21 52 7 36 3Z" />
        <path className="m-fold" d="M31 6C20 12 17 24 17 36c0 7-2 11-5 15" />
        <path className="m-dark" d="M36 11c-12 3-17 14-17 26 0 9 7 16 17 19 10-3 17-10 17-19 0-12-5-23-17-26Z" />
        <path className="m-iron" d="M24 31c3-5 7-6 12-6s9 1 12 6c1 9 0 16-5 21l-7 4-7-4c-5-5-6-12-5-21Z" />
        <path className="m-side" d="M36 25c5 0 9 1 12 6 1 9 0 16-5 21l-7 4Z" />
        <path className="m-seam" d="M36 27v13l-2.5 4h5L36 40M25 43l5 3-1 5M47 43l-5 3 1 5" />
        <path className="m-dark" d="M24.5 34l10 2.5-1.5 4q-6 .5-8.5-3ZM47.5 34l-10 2.5 1.5 4q6 .5 8.5-3Z" />
        {/* Half the way of the pointer, so the eyes stay in their slits. */}
        <g transform="scale(0.5)">
          <g className="m-eyes">
            <g transform="scale(2)">
              <path className="m-blink" d={cheer ? "M27 39q2.5-4 5 0M40 39q2.5-4 5 0" : mood === "urgent" ? "M26.5 35.5l6 3M45.5 35.5l-6 3" : "M27 36.8l5 1.2M45 36.8l-5 1.2"} />
            </g>
          </g>
        </g>
        <path className="m-mouth" d={MOUTHS[mood]} />
        <circle className="m-clasp" cx="36" cy="60" r="5.2" />
        <path className="m-tick" d="M33.7 60l1.8 1.8 3.2-3.6" />
      </g>
      {mood === "cheer" && (
        <g className="m-party">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <circle className={`p${n % 3}`} cx="36" cy="40" r="2.4" key={n} style={{ "--go": `rotate(${n * 45}deg) translateY(-38px)` } as CSSProperties} />
          ))}
        </g>
      )}
    </svg>
  );
}
