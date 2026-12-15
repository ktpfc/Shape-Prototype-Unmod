import { useLayoutEffect } from "react";
import { PROMPTS } from "./data";
import { StoreProvider, useShape } from "./store";
import { Home } from "./screens/Home";
import { JapanPage } from "./screens/JapanPage";
import { PARTICIPANT, SUBTASK_PATHS, TASK_2_PATH, url } from "./mode";
import { TASK_COMPLETE } from "./research";
import { Search } from "./screens/Search";
import { Handover, PlannerScreen } from "./screens/Planner";
import { ActivitySheet, AdvisorSheet, AskSheet, AuthSheet, Browser, ShareSheet, TripScreen } from "./screens/Trip";
import { Handoff, Sent } from "./screens/Handoff";

const NAV: { group: string; items: [string, string][] }[] = [
  { group: "Search", items: [["home", "Homepage"], ["japan", "Japan page · after closing search"], ["search", "Search · default"], ["searching", "Searching"], ["results", "Results · trip idea detected"], ["results-plain", "Results · destination only"]] },
  { group: "Trip planner · conversation", items: [["handover", "Search → planner loading"], ["planner", "Picks up your search"], ["planner-all", "Full conversation · from “Japan”"], ["planner-stays", "Adaptive · stays & onsens"], ["planner-budget", "Adaptive · budget"], ["review", "Review your brief"], ["building", "Building the itinerary"], ["ready", "Draft ready"]] },
  { group: "Itinerary", items: [["trip", "Flights, hotels & tours"], ["swap", "Swap a hotel"], ["search-hotels", "Search connectors · hotels"], ["ask", "Ask AI to change it"], ["share", "Share with someone"]] },
  { group: "Advisor", items: [["connecting", "Invite · connecting"], ["live", "Live co-planning"], ["handoff", "Hand off to a specialist"], ["sent", "Sent to advisor"]] },
];

function currentId(s: ReturnType<typeof useShape>) {
  if (s.screen === "search") return !s.query ? "search" : s.searching ? "searching" : s.reading?.isPlanning ? "results" : "results-plain";
  if (s.screen === "trip") {
    if (s.overlay?.type === "swap") return "swap";
    if (s.overlay?.type === "ask") return "ask";
    if (s.overlay?.type === "auth") return "save-out";
    if (s.overlay?.type === "share") return "share";
    if (s.overlay?.type === "advisor") return s.live === "connecting" ? "connecting" : "live";
    return "trip";
  }
  if (s.screen === "planner") {
    if (s.planPhase === "ready") return "ready";
    if (s.planPhase === "building") return "building";
    return s.current === "review" ? "review" : s.current === "stays" || s.current === "bath" ? "planner-stays" : s.current === "budget" ? "planner-budget" : "planner";
  }
  if (s.screen === "handoff") return s.handoffMode === "book" ? "book" : "handoff";
  return s.screen === "home" && s.page === "japan" ? "japan" : s.screen;
}

function ProtoNav() {
  const s = useShape();
  const cur = currentId(s);
  return (
    <nav className="proto-nav" aria-label="Prototype screens">
      <h1>TA Agentic Experience</h1>
      <p>Shape: customers plan a whole luxury trip, from a search to an advisor. Jump to any screen.</p>
      <div className="proto-nav__group">
        <h2>Participant links</h2>
        <ol>
          <li><a href={url("/")} target="_blank" rel="noreferrer">Task 1 · Japan page (view only) ↗</a></li>
          <li><a href={url(TASK_2_PATH)} target="_blank" rel="noreferrer">Task 2 · Search open ↗</a></li>
        </ol>
        <h2>Task 2, split for Optimal Workshop</h2>
        <ol>
          <li><a href={url(SUBTASK_PATHS["2.1"])} target="_blank" rel="noreferrer">2.1 · Search and trip planner, to the draft ↗</a></li>
          <li><a href={url(SUBTASK_PATHS["2.2"])} target="_blank" rel="noreferrer">2.2 · Your draft ↗</a></li>
          <li><a href={url(SUBTASK_PATHS["2.3"])} target="_blank" rel="noreferrer">2.3 · Itinerary, make two changes ↗</a></li>
          <li><a href={url(SUBTASK_PATHS["2.4"])} target="_blank" rel="noreferrer">2.4 · Itinerary, next steps ↗</a></li>
        </ol>
      </div>
      {NAV.map((g) => (
        <div key={g.group} className="proto-nav__group">
          <h2>{g.group}</h2>
          <ol>
            {g.items.map(([id, label]) => (
              <li key={id}><a href={`#${id}`} className={cur === id ? "is-current" : ""} aria-current={cur === id ? "page" : undefined} onClick={(e) => { e.preventDefault(); s.jump(id); }}>{label}</a></li>
            ))}
          </ol>
        </div>
      ))}
      <div className="proto-nav__group">
        <h2>Try a search</h2>
        <div className="proto-nav__prompts">
          {PROMPTS.map((p) => <button key={p} onClick={() => s.search(p)}>“{p}”</button>)}
          <button onClick={() => s.search("Japan")}>“Japan”</button>
        </div>
      </div>
    </nav>
  );
}

/** Anything a participant might try to tap or type in. */
const INTERACTIVE = 'button, a, input, textarea, select, label, summary, [role="button"], [role="tab"], [role="link"], [tabindex]';
const looksTappable = (t: EventTarget | null) => t instanceof Element && (!!t.closest(INTERACTIVE) || getComputedStyle(t).cursor === "pointer");

function Phone() {
  const s = useShape();
  const o = s.overlay;
  // Once a task is complete, the phone stops responding (scrolling still works), and trying to carry on
  // flashes the "Task complete" message, so participants go back to Optimal instead of into the next task.
  const stop = (e: React.SyntheticEvent) => {
    if (!s.taskDone) return;
    e.preventDefault(); e.stopPropagation();
    if ((e.type === "click" || e.type === "keydown") && (e.type === "keydown" || looksTappable(e.target))) s.nudgeDone();
  };
  const lock = s.taskDone ? { onClickCapture: stop, onMouseDownCapture: stop, onPointerDownCapture: (e: React.PointerEvent) => { if (looksTappable(e.target)) stop(e); }, onKeyDownCapture: stop, onSubmitCapture: stop } : {};
  return (
    <div className={`device${s.taskDone ? " is-done" : ""}`} {...lock}>
      <div className="chrome chrome--top"><img src="assets/chrome-top.png" alt="" /></div>
      <div className={`screen${o ? " is-stacked" : ""}`} id="screen">
        {/* The page behind search is only kept while it can be seen. Its long images and video take a lot of
            memory, which matters on older iPhones once the planner or itinerary is open on top. */}
        {(s.screen === "home" || s.screen === "search" || s.screen === "handover") && (s.page === "japan" ? <JapanPage /> : <Home />)}
        <div className="layer--base" style={{ position: "absolute", inset: 0, pointerEvents: s.screen === "home" ? "none" : undefined }}>
          {s.screen === "search" && <Search />}
          {s.screen === "handover" && <Handover />}
          {s.screen === "planner" && <PlannerScreen />}
          {s.screen === "trip" && <TripScreen />}
          {s.screen === "handoff" && <Handoff />}
          {s.screen === "sent" && <Sent />}
        </div>
        {o?.type === "swap" && <Browser key={`s${o.slot}`} mode={{ kind: "swap", slot: o.slot }} />}
        {o?.type === "add" && <Browser key={`a${o.day}`} mode={{ kind: "add", day: o.day }} />}
        {o?.type === "ask" && <AskSheet />}
        {o?.type === "advisor" && <AdvisorSheet />}
        {o?.type === "auth" && <AuthSheet intent={o.intent} />}
        {o?.type === "share" && <ShareSheet />}
        {o?.type === "activity" && <ActivitySheet />}
        {s.toast && <div className="toast" role="status">{s.toast}</div>}
        {s.taskDone && <div key={s.doneNudge} className={`task-done${s.doneNudge ? " is-nudged" : ""}`} role="status"><span aria-hidden="true">✓</span>{TASK_COMPLETE}</div>}
      </div>
      <div className="chrome chrome--bottom"><img src="assets/chrome-bottom.png" alt="" /></div>
    </div>
  );
}

// Participant views (/ and /task-2): just the phone, without the screen list, so user-testing
// participants aren't distracted. The facilitator view keeps the list for jumping between screens.

/** Desktop: how the phone fits the window, in this order:
    1. full size with the pretend iPhone bars, if it fits;
    2. otherwise hide the bars and use the height there is, still at full size;
    3. if even the phone without bars doesn't fit, scale it down, only as much as needed, to 90% at most;
    4. if it still doesn't fit at 90%, make it shorter.
    So the bottom of the screen never needs page scrolling. */
const FULL_HEIGHT = 844, BARS = 97 + 78, MIN_ZOOM = 0.9, PAGE_PADDING = 24, MIN_HEIGHT = 500;
function useFitToWindow() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const set = (zoom: number, height: number, bars: boolean) => {
      root.style.setProperty("--stage-zoom", String(zoom));
      root.style.setProperty("--device-h", `${Math.floor(height)}px`);
      root.classList.toggle("is-compact", !bars);
    };
    const fit = () => {
      const space = window.innerHeight - PAGE_PADDING;
      const noBars = FULL_HEIGHT - BARS; // the phone's screen without the pretend bars
      if (window.innerWidth <= 500 || space >= FULL_HEIGHT) { root.style.removeProperty("--stage-zoom"); root.style.removeProperty("--device-h"); root.classList.remove("is-compact"); return; }
      if (space >= noBars) return set(1, space, false);
      if (space >= noBars * MIN_ZOOM) return set(space / noBars, noBars, false);
      set(MIN_ZOOM, Math.max(MIN_HEIGHT, space / MIN_ZOOM), false);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
}

function Stage() {
  const s = useShape();
  useFitToWindow();
  // Tasks 2.1–2.4 wait a moment while the last task's progress is loaded.
  if (!s.ready) return null;
  return (
    <>
      {!PARTICIPANT && <ProtoNav />}
      <div className="stage">
        <Phone />
      </div>
    </>
  );
}

export default function App() {
  return <StoreProvider><Stage /></StoreProvider>;
}
