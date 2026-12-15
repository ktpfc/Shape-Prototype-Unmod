import { useLayoutEffect } from "react";
import { PROMPTS } from "./data";
import { StoreProvider, useShape } from "./store";
import { Home } from "./screens/Home";
import { JapanPage } from "./screens/JapanPage";
import { PARTICIPANT, SUBTASK, SUBTASK_PATHS, TASK, TASK_2_PATH, url, type Subtask } from "./mode";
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

/** Task 2: a way back to the start if a participant gets stuck. Reloading clears everything. */
function RestartTask2() {
  const restart = (e: React.MouseEvent) => {
    e.preventDefault();
    if (window.confirm("Start Task 2 again from the beginning? Anything you've done in this task will be cleared.")) window.location.assign(url(TASK_2_PATH));
  };
  return (
    <p className="restart">
      Stuck? <a href={url(TASK_2_PATH)} onClick={restart}>Go back to the start of Task 2</a>
    </p>
  );
}

/** Tasks 2.1–2.4: back to how this task started. 2.1 starts from scratch; the others go back to where the last task finished. */
function RestartSubtask({ sub }: { sub: Subtask }) {
  const href = url(SUBTASK_PATHS[sub]) + "?restart";
  const restart = (e: React.MouseEvent) => {
    e.preventDefault();
    if (window.confirm(`Start Task ${sub} again from the beginning? Anything you've done in this task will be cleared.`)) window.location.assign(href);
  };
  return (
    <p className="restart">
      Stuck? <a href={href} onClick={restart}>Go back to the start of Task {sub}</a>
    </p>
  );
}

/** Desktop: the phone is shown at full size when the window is tall enough. If it isn't, the pretend iPhone bars
    are hidden and the phone is shown at 90%, and if it still doesn't fit, it gets shorter. That way the bottom of
    the screen and the restart link never need page scrolling. */
const ZOOM = 0.9, FULL_HEIGHT = 844, PAGE_PADDING = 48, BELOW_PHONE = 36, MIN_HEIGHT = 500;
function useFitToWindow() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const fit = () => {
      const fullSize = window.innerWidth <= 500 || window.innerHeight >= FULL_HEIGHT + BELOW_PHONE + PAGE_PADDING;
      if (fullSize) { root.style.removeProperty("--stage-zoom"); root.style.removeProperty("--device-h"); root.classList.remove("is-compact"); return; }
      const fits = (window.innerHeight - PAGE_PADDING) / ZOOM - BELOW_PHONE; // the tallest phone that fits at 90%, before scaling
      root.style.setProperty("--stage-zoom", String(ZOOM));
      root.style.setProperty("--device-h", `${Math.max(MIN_HEIGHT, Math.floor(Math.min(fits, FULL_HEIGHT)))}px`);
      root.classList.add("is-compact");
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
        {SUBTASK ? <RestartSubtask sub={SUBTASK} /> : TASK === "2" && <RestartTask2 />}
      </div>
    </>
  );
}

export default function App() {
  return <StoreProvider><Stage /></StoreProvider>;
}
