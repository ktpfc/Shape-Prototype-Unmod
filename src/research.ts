// Unmoderated testing (Optimal Workshop): Task 2 is split into four tasks, each opened from its own link.
// Optimal closes the tab when a task ends, so progress is saved in the browser (localStorage) after every
// action, and the next task's link picks it up. Each participant gets a random ID, and what they enter is
// also sent to a Google Sheet (see google-sheet/ and the README) so it can be read task by task.
import type { Brief, Change, Trip } from "./data";
import type { Reading } from "./intent";
import type { Q } from "./conversation";
import type { Msg, PMsg, PlanPhase } from "./store";
import { SUBTASK, type Subtask } from "./mode";

/** The Google Apps Script web app that writes rows to the sheet. Leave empty to turn recording off. */
export const SHEET_URL = "https://script.google.com/macros/s/AKfycbxvmPcCqlMB6p-Qx2AFias7-XCQtEHOvq-C-ptNb3OE1qmd5OexAo0Qyc7J8fJjBaV2/exec";

/** Task 2.3 ends with the "Task complete" message after this many changes to the itinerary. 0 turns it off. */
export const CHANGES_TO_COMPLETE_2_3 = 2;

export const TASK_COMPLETE = "Task complete! Return to Optimal to proceed to the next task.";

/** Everything needed to pick the trip up in the next task. */
export type Snap = {
  query: string; reading: Reading | null; planFor: string | null;
  brief: Brief; pMsgs: PMsg[]; answered: Q[]; current: Q | null; planPhase: PlanPhase;
  trip: Trip; changes: Change[]; choices: { groups: [string, string][]; added: { productId: string; day: number }[]; removed: string[] };
  askMsgs: Msg[]; signedIn: boolean; saved: boolean; shared: { email: string; role: "view" | "edit" }[]; advisorKnown: boolean;
  /** Itinerary changes made in the task so far (for 2.3). */
  count: number;
};
type Saved = { pid: string; latest?: Snap & { sub: Subtask }; start: Partial<Record<Subtask, Snap>> };

const KEY = "shape-unmod";
const TAB_KEY = "shape-unmod-tab";

function readAll(): Saved {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (d && typeof d.pid === "string") return { start: {}, ...d }; } catch { /* nothing saved */ }
  return { pid: newId(), start: {} };
}
function writeAll(d: Saved) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked: the task still works, it just won't carry on */ } }
function newId() { return "P-" + Math.random().toString(36).slice(2, 8).toUpperCase(); }

let pid = "";
export const participantId = () => pid;

/** How this task opened. */
export type Entry =
  | { how: "fresh" | "restart-2.1" }            // Task 2.1 from the start
  | { how: "resume"; snap: Snap }               // the same tab reloaded (e.g. Safari freed memory)
  | { how: "carried"; snap: Snap }              // picked up where the last task finished
  | { how: "restart"; snap: Snap | null }       // "Go back to the start" for this task
  | { how: "fallback" };                        // nothing saved: fill in with a sample trip

/** Works out what this task link should open with. Call once, on load. */
export function enter(sub: Subtask): Entry {
  const params = new URLSearchParams(window.location.search);
  const restart = params.has("restart");
  if (restart) {
    params.delete("restart");
    const qs = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
  }
  let tab: string | null = null;
  try { tab = sessionStorage.getItem(TAB_KEY); sessionStorage.setItem(TAB_KEY, sub); } catch { /* ignore */ }
  const d = readAll();
  pid = d.pid;
  const resuming = !restart && tab === sub && d.latest?.sub === sub;

  if (sub === "2.1") {
    if (resuming) return { how: "resume", snap: d.latest! };
    // A new participant (or a restart): clear everything saved before. A restart keeps the same participant ID.
    // ?pid=TEST-01 on the 2.1 link names the participant, so test sessions are easy to spot in the sheet.
    const named = (params.get("pid") ?? "").replace(/[^\w-]/g, "").slice(0, 24);
    if (!restart) pid = named || newId();
    writeAll({ pid, start: {} });
    return { how: restart ? "restart-2.1" : "fresh" };
  }
  writeAll(d);
  if (restart) return { how: "restart", snap: d.start[sub] ?? null };
  if (resuming) return { how: "resume", snap: d.latest! };
  return d.latest ? { how: "carried", snap: d.latest } : { how: "fallback" };
}

/** Keeps the state this task started with, so "Go back to the start" can return to it. */
export function markStart(sub: Subtask, snap: Snap) {
  const d = readAll();
  d.start[sub] = snap;
  writeAll(d);
}

/** Saves the latest state. Called after every change. */
export function save(sub: Subtask, snap: Snap) {
  const d = readAll();
  if (d.pid !== pid) return; // another tab started a new participant since
  d.latest = { ...snap, sub };
  writeAll(d);
}

/* ---------- Google Sheet ---------- */

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
/** Device, browser and OS from the browser's user agent, e.g. "Desktop", "Chrome 142", "macOS". Worked out once. */
const env = (() => {
  const ua = navigator.userAgent;
  const v = (re: RegExp) => ua.match(re)?.[1] ?? "";
  // iPads on iPadOS 13+ say they're Macs; touch gives them away.
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const device = ipad || (/Android/.test(ua) && !/Mobile/.test(ua)) ? "Tablet" : /iPhone|iPod|Android.*Mobile|Mobile/.test(ua) ? "Mobile" : "Desktop";
  const browser =
    /Edg(e|A|iOS)?\//.test(ua) ? `Edge ${v(/Edg(?:e|A|iOS)?\/(\d+)/)}`
    : /OPR\/|Opera/.test(ua) ? `Opera ${v(/OPR\/(\d+)/)}`
    : /SamsungBrowser\//.test(ua) ? `Samsung Internet ${v(/SamsungBrowser\/(\d+)/)}`
    : /Firefox\/|FxiOS\//.test(ua) ? `Firefox ${v(/(?:Firefox|FxiOS)\/(\d+)/)}`
    : /CriOS\//.test(ua) ? `Chrome ${v(/CriOS\/(\d+)/)}`
    : /Chrome\//.test(ua) ? `Chrome ${v(/Chrome\/(\d+)/)}`
    : /Safari\//.test(ua) ? `Safari ${v(/Version\/(\d+(?:\.\d+)?)/)}`
    : "Other";
  const os =
    /Windows NT/.test(ua) ? "Windows"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /iPhone|iPod/.test(ua) || ipad ? `${ipad ? "iPadOS" : "iOS"} ${v(/OS (\d+[_.]\d+)/).replace("_", ".")}`.trim()
    : /Android/.test(ua) ? `Android ${v(/Android (\d+(?:\.\d+)?)/)}`
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /Linux/.test(ua) ? "Linux"
    : "Other";
  return { device, browser: browser.trim(), os };
})();
/** The browser window's size when the row was sent, e.g. "1366×657". */
const windowSize = () => `${window.innerWidth}×${window.innerHeight}`;

let screenName = "";
/** The screen (and sheet) on show, added to every row. */
export const setScreenName = (x: string) => { screenName = x; };

/** Sends one row to the sheet. Email addresses are removed. sendBeacon still delivers if Optimal closes the tab. */
export function log(event: string, detail = "") {
  if (!SUBTASK) return;
  const row = { time: new Date().toISOString(), participant: pid, task: SUBTASK, screen: screenName, event, detail: detail.replace(EMAIL, "[email]"), device: env.device, browser: env.browser, os: env.os, window: windowSize() };
  if (!SHEET_URL) { if (import.meta.env.DEV) console.info("[research]", row); return; }
  try {
    const body = new Blob([JSON.stringify(row)], { type: "text/plain" });
    if (!navigator.sendBeacon?.(SHEET_URL, body)) fetch(SHEET_URL, { method: "POST", body, mode: "no-cors", keepalive: true }).catch(() => {});
  } catch { /* recording must never break the task */ }
}
