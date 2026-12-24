// Light or dark: the person's choice in this browser, else the device's setting.
const KEY = "operion-theme";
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
  device.addEventListener("change", apply);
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
