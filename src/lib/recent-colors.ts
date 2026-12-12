"use client";

import { isThemeColor } from "./theme-schema";

const STORAGE_KEY = "inkset:recent-colors";
const CHANGE_EVENT = "inkset:recent-colors-changed";
const LIMIT = 8;

let cachedRaw = "";
let cachedColors: string[] = [];

function parse(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value): value is string => typeof value === "string")
      .filter(isThemeColor)
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

/** useSyncExternalStore 的快照：返回原始字符串，保证引用稳定。 */
export function getRecentColorsSnapshot(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? "";
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedColors = parse(raw);
    }
    return cachedRaw;
  } catch {
    return "";
  }
}

export function getRecentColorsServerSnapshot(): string {
  return "";
}

export function parseRecentColors(raw: string): string[] {
  if (raw === "") return [];
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedColors = parse(raw);
  }
  return cachedColors;
}

export function subscribeRecentColors(callback: () => void): () => void {
  function onChange() {
    callback();
  }
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** 记下最近用过的合法颜色，最多 8 个；重复颜色会被移到最前面。 */
export function rememberColor(color: string) {
  if (!isThemeColor(color)) return;
  try {
    const previous = parse(localStorage.getItem(STORAGE_KEY) ?? "");
    const next = [color, ...previous.filter((item) => item !== color)].slice(0, LIMIT);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    cachedRaw = JSON.stringify(next);
    cachedColors = next;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // 隐私模式下写不进去，不影响取色
  }
}
