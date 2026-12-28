// Light or dark: the person's choice in this browser, else the device's setting.
const KEY = "operion-theme";
const MOTION = "operion-motion"; // "on" = play animations although the device has them off
export const isDark = () => document.documentElement.dataset.theme === "dark";
export function startTheme() {
  const device = window.matchMedia("(prefers-color-scheme: dark)");
  const saved = () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null; // storage switched off
    }
  };
  const apply = () => (document.documentElement.dataset.theme = saved() ?? (device.matches ? "dark" : "light"));
  apply();
  try {
    document.documentElement.dataset.motion = localStorage.getItem(MOTION) ?? "";
  } catch {
    // As the device says.
  }
  device.addEventListener("change", apply);
}
export const deviceIsStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const motionOn = () => document.documentElement.dataset.motion === "on";
export function setMotion(on: boolean) {
  document.documentElement.dataset.motion = on ? "on" : "";
  try {
    localStorage.setItem(MOTION, on ? "on" : "");
  } catch {
    // Only this visit then.
  }
}
export function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Only this visit then.
  }
  return next === "dark";
}
