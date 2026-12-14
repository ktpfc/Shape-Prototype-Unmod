// How the prototype was opened, from the URL path.
//   /                          Task 1 (participants): the Japan page, view only (scroll only)
//   /task-2                    Task 2 (participants): search already open, fully interactive
//   /task-2-1 … /task-2-4      Task 2 split into four Optimal Workshop tasks, each carrying on from the last
//   (FACILITATOR_PATH)         Facilitator view, with the screen list. Never linked from a participant view.
// Any other path (or an edited link) opens Task 1, so participants always land at the start of the test.
// Older links still work: ?participant&task=2 opens Task 2, and ?participant on its own opens Task 1.
//
// The facilitator path only hides the facilitator view; it isn't a password. Anyone who has the link can open it.
export const FACILITATOR_PATH = "/facilitate-avrzp9jcz4";
export const TASK_2_PATH = "/task-2";
/** Task 2 split into four Optimal Workshop tasks. Each link carries on from the one before (see research.ts). */
export type Subtask = "2.1" | "2.2" | "2.3" | "2.4";
export const SUBTASK_PATHS: Record<Subtask, string> = { "2.1": "/task-2-1", "2.2": "/task-2-2", "2.3": "/task-2-3", "2.4": "/task-2-4" };

/** Where the app is hosted: "/" locally and on Vercel, "/Shape-Prototype/" on GitHub Pages. */
export const BASE = import.meta.env.BASE_URL;
/** A full link to one of the paths above, inside wherever the app is hosted. */
export const url = (p: string) => BASE + p.replace(/^\//, "");

const pathname = window.location.pathname;
const path = ("/" + (pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\//, ""))).replace(/\/+$/, "") || "/";
const params = new URLSearchParams(window.location.search);

export const PARTICIPANT = path !== FACILITATOR_PATH;
/** Which part of the split Task 2 this link opens, if any. */
export const SUBTASK: Subtask | null = PARTICIPANT ? ((Object.keys(SUBTASK_PATHS) as Subtask[]).find((k) => SUBTASK_PATHS[k] === path) ?? null) : null;
export const TASK: "1" | "2" | null = PARTICIPANT ? (path === TASK_2_PATH || SUBTASK || params.get("task") === "2" ? "2" : "1") : null;
/** Task 1: the Japan page only scrolls; nothing on it responds to taps. */
export const VIEW_ONLY = TASK === "1";
