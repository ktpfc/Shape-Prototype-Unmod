import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ADULTS_ONLY, ADVISOR, BUDGET_MAX, BUDGET_MIN, DEFAULT_BRIEF, FAMILY_FAVOURITES, ORIGINS, PRODUCTS, buildTrip, byId, legs, suggestPlaces, placeLabel, rankExperiences, repace, slotKey, totals, travellersLabel, tripTitle,
  type Brief, type Change, type City, type Interest, type Pace, type Trip,
} from "./data";
import { parseBudget, read, type Reading } from "./intent";
import { MONTHS } from "./data";
import { SUBTASK, TASK } from "./mode";
import { CHANGES_TO_COMPLETE_2_3, enter, log, markStart, save, setScreenName, type Snap } from "./research";
import { ack, ask as askQ, knownFrom, nextQ, summary, ORDER, applies, STRIP, type Q } from "./conversation";

export type Screen = "home" | "search" | "handover" | "planner" | "trip" | "handoff" | "sent";
export type PMsg = { id: number; who: "ai" | "user"; text?: string; q?: Q; kind?: "build" | "ready" };
export type PlanPhase = "asking" | "building" | "ready";
export type Overlay = null | { type: "swap"; slot: string } | { type: "add"; day: number } | { type: "ask" } | { type: "advisor" } | { type: "auth"; intent: "save" | "share" } | { type: "share" } | { type: "activity" };
export type Card =
  | { type: "update"; title: string; lines: string[]; undoId?: number }
  | { type: "confirm"; yes: string; no: string; state: "open" | "yes" | "no" | "closed" }
  | { type: "suggest"; productId: string; day: number; state: "open" | "accepted" | "declined" }
  | { type: "trip" }
  | { type: "handoff" };
export type Msg = { id: number; who: "ai" | "user" | "advisor" | "system"; text?: string; card?: Card };
export type LiveState = "off" | "connecting" | "live";

let msgSeq = 0;
const m = (who: Msg["who"], text?: string, card?: Card): Msg => ({ id: ++msgSeq, who, text, card });

const pm = (who: PMsg["who"], text?: string, extra: Partial<PMsg> = {}): PMsg => ({ id: ++msgSeq, who, text, ...extra });
type Choices = { groups: Map<string, string>; added: { productId: string; day: number }[]; removed: Set<string> };
type Checkpoint = { id: number; label: string; trip: Trip; brief: Brief; choices: Choices };

/** Says how many people are travelling in so many words, e.g. "4 adults", "the two of us", "for 6", "solo".
    Mentioning someone ("for my dad", "my mum doesn't eat fish") isn't enough to change who's coming. */
const SAYS_HOW_MANY = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(adults?|people|of us|kids?|children|child|teens?|teenagers|travell?ers)\b|\b(just|only)\s+(me|myself|us( two)?|the (two|2) of us)\b|\bthe (two|2) of us\b|\bsolo\b|\bfor (\d+|two|three|four|five|six|seven|eight|nine|ten)\b(?!\s*(nights?|days?|weeks?))/;
// Answers used when the prototype nav jumps into the middle of a conversation.
const DEMO: Partial<Record<Q, Partial<Brief>>> = {
  surprise: { surprise: true }, flights: { from: "Brisbane", cabin: "Business" }, stays: { stayStyle: ["Ryokans & onsens", "Grand hotels"] },
  bath: { bath: true }, budget: { budget: 22000 },
};

const SAMPLE = "10 nights in Japan for our anniversary in April, we love food and design";

function useStore() {
  const [screen, setScreen] = useState<Screen>(TASK === "2" ? "search" : "home");
  /** The page behind search: the homepage at first, the Japan page once search has been closed. */
  const [page, setPage] = useState<"home" | "japan">(TASK ? "japan" : "home");
  /** Where the planner's back button goes: search results, or the Japan page when opened from its FAB. */
  const [plannerFrom, setPlannerFrom] = useState<"search" | "japan">("search");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const [brief, setBrief] = useState<Brief>(DEFAULT_BRIEF);
  const [trip, setTrip] = useState<Trip>({ slots: [] });
  const [changes, setChanges] = useState<Change[]>([]);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [hours, setHours] = useState<"in" | "out">("in");
  const [live, setLive] = useState<LiveState>("off");
  const [connectStep, setConnectStep] = useState(0);
  const [liveMsgs, setLiveMsgs] = useState<Msg[]>([]);
  const [advisorTyping, setAdvisorTyping] = useState(false);
  const [askMsgs, setAskMsgs] = useState<Msg[]>([]);
  const [aiTyping, setAiTyping] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(true);
  const [saved, setSaved] = useState(false);
  const [shared, setShared] = useState<{ email: string; role: "view" | "edit" }[]>([]);
  const [handoffMode, setHandoffMode] = useState<"send" | "book">("send");
  const [handoffFrom, setHandoffFrom] = useState<Screen>("trip");
  const [sentWith, setSentWith] = useState({ method: "Live chat", when: "As soon as possible" });
  const [pMsgs, setPMsgs] = useState<PMsg[]>([]);
  const [current, setCurrent] = useState<Q | null>(null);
  const [answered, setAnswered] = useState<Q[]>([]);
  const [pTyping, setPTyping] = useState(false);
  const [planPhase, setPlanPhase] = useState<PlanPhase>("asking");
  const [planFor, setPlanFor] = useState<string | null>(null);
  /** The advisor is only named once the participant has been matched with her (live chat or "Send to specialist"). */
  const [advisorKnown, setAdvisorKnown] = useState(false);
  /** Changes that can be undone, newest last. Each is the trip as it was before one action. */
  const [undoStack, setUndoStack] = useState<Checkpoint[]>([]);
  const timers = useRef<number[]>([]);
  /** What the participant changed in the itinerary, so rebuilding after an edited answer keeps it:
      hotels/flights they swapped (by group), experiences added, and experiences removed. */
  const choices = useRef<Choices>({ groups: new Map<string, string>(), added: [], removed: new Set<string>() });
  const resetTrip = () => { ref.current.trip = { slots: [] }; setTrip({ slots: [] }); setChanges([]); choices.current = { groups: new Map(), added: [], removed: new Set() }; stack.current = []; setUndoStack([]); };
  const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => clearTimers(), []);

  // Keep the latest state available to timed callbacks.
  const ref = useRef({ trip, brief, changes, liveMsgs, answered: new Set<Q>(answered), current, advisorKnown });
  ref.current = { trip, brief, changes, liveMsgs, answered: new Set<Q>(answered), current, advisorKnown };

  /** "your advisor" until the participant has been matched with Nadine, then her name. */
  const adv = () => (ref.current.advisorKnown ? ADVISOR.first : "your advisor");
  const Adv = () => (ref.current.advisorKnown ? ADVISOR.first : "Your advisor");
  const meetAdvisor = () => { ref.current.advisorKnown = true; setAdvisorKnown(true); };

  /* ---------- Undo ---------- */
  const stack = useRef<Checkpoint[]>([]);
  const cloneChoices = () => ({ groups: new Map(choices.current.groups), added: [...choices.current.added], removed: new Set(choices.current.removed) });
  /** Runs one action and, if it changed the trip, keeps how the trip was before so it can be undone. Returns the undo id. */
  function track(label: string, fn: () => void): number | null {
    const cp: Checkpoint = { id: ++msgSeq, label, trip: ref.current.trip, brief: ref.current.brief, choices: cloneChoices() };
    fn();
    if (ref.current.trip === cp.trip && ref.current.brief === cp.brief) return null;
    stack.current = [...stack.current, cp]; setUndoStack(stack.current);
    return cp.id;
  }
  function restore(cp: Checkpoint) {
    ref.current.trip = cp.trip; ref.current.brief = cp.brief; choices.current = cp.choices;
    setTrip(cp.trip); setBrief(cp.brief);
  }
  /** Undo the latest change (or a given one, if it's still the latest). */
  function undo(id?: number) {
    const top = stack.current[stack.current.length - 1];
    if (!top || (id !== undefined && top.id !== id)) return;
    stack.current = stack.current.slice(0, -1); setUndoStack(stack.current);
    restore(top);
    note(`Undid: ${top.label}`, "you");
    setAskMsgs((x) => x.map((y) => (y.card?.type === "update" && y.card.undoId === top.id ? { ...y, card: { ...y.card, undoId: undefined, title: `Undone: ${y.card.title}` } } : y)));
    showToast("Undone. Your trip is back to how it was.");
  }

  const flash = (key: string) => { setFresh(key); later(2000, () => setFresh((k) => (k === key ? null : k))); };
  const note = (text: string, by: Change["by"], reason?: string) => {
    log(text.startsWith("Typed in the planner") ? "Planner note" : by === "you" ? "Change" : by === "ai" ? "AI change" : "Advisor change", reason ? `${text} (${reason})` : text);
    setChanges((c) => [...c, { id: ++msgSeq, text, reason, by }]);
  };
  const showToast = (t: string) => { setToast(t); later(2600, () => setToast((x) => (x === t ? null : x))); };
  /** For things that look tappable but aren't part of the user-testing journey. */
  const notInPrototype = () => { log("Tapped", "Something that isn't in the prototype"); showToast("This isn't part of today's prototype."); };

  function search(q: string) {
    const text = q.trim();
    if (!text) return;
    log("Searched", text);
    setQuery(text);
    setReading(read(text));
    setScreen("search");
    setSearching(true);
    later(2300, () => setSearching(false));
  }
  function clearSearch() { setQuery(""); setReading(null); setSearching(false); }
  function closeSearch() { clearSearch(); setPage("japan"); setScreen("home"); }

  /* ---------- Conversational trip planner ---------- */
  function opening(r: Reading) {
    const fromSearch = r.facets.length > 1;
    const msgs = [pm("ai", fromSearch
      ? "Welcome to your trip planner. I've brought your search across, so we can pick up right where you left off."
      : `Welcome to your trip planner. Let's shape your ${r.brief.destination} trip together. It only takes a few taps.`)];
    return { msgs, ans: new Set<Q>(knownFrom(r.facets)) };
  }

  function setConversation(msgs: PMsg[], ans: Set<Q>, cur: Q | null, b: Brief, phase: PlanPhase = "asking") {
    ref.current.brief = b; ref.current.answered = ans; ref.current.current = cur;
    setBrief(b); setPMsgs(msgs); setAnswered([...ans]); setCurrent(cur); setPlanPhase(phase); setPTyping(false);
  }

  function startPlanning(b?: Brief) {
    setPlannerFrom("search");
    const r = reading ?? read(query || "Japan");
    const nb = b ?? r.brief;
    setScreen("handover");
    // Coming back from search to the same idea resumes the conversation.
    if (planFor === nb.raw && pMsgs.length) { later(1600, () => setScreen("planner")); return; }
    setPlanFor(nb.raw);
    resetTrip();
    later(3200, () => {
      const { msgs, ans } = opening(r);
      setConversation([...msgs, pm("ai", askQ("confirm", nb), { q: "confirm" })], ans, "confirm", nb);
      setScreen("planner");
    });
  }

  function aiNext(b: Brief, ans: Set<Q>, ackText: string | null) {
    setPTyping(true);
    later(750, () => {
      setPTyping(false);
      const n = nextQ(b, ans);
      const add: PMsg[] = [];
      if (ackText) add.push(pm("ai", ackText));
      const updating = n === "review" && ref.current.trip.slots.length > 0;
      const qText = updating ? "Here's your updated brief. I'll update your itinerary to match, and keep the hotels, flights and experiences you chose yourself." : n && askQ(n, b);
      if (n) add.push(pm("ai", qText as string, { q: n }));
      setPMsgs((x) => [...x, ...add]);
      ref.current.current = n;
      setCurrent(n);
    });
  }

  function answer(q: Q, patch: Partial<Brief> = {}, echo = true) {
    const b = { ...ref.current.brief, ...patch };
    log("Planner answer", `${q}: ${summary(q, b)}`);
    const ans = new Set(ref.current.answered);
    ans.add(q);
    ref.current.brief = b; ref.current.answered = ans; ref.current.current = null;
    setBrief(b); setAnswered([...ans]); setCurrent(null);
    if (echo) setPMsgs((x) => [...x, pm("user", summary(q, b))]);
    if (q === "review") { buildItinerary(b); return; }
    aiNext(b, ans, ack(q, b));
  }

  /** "Change something" on the first question: ask everything rather than trusting the search. */
  function changeBasics(echo = true) {
    const b = ref.current.brief;
    log("Planner answer", "confirm: Let me change a few things");
    const ans = new Set<Q>(["confirm"]);
    ref.current.answered = ans; ref.current.current = null;
    setAnswered([...ans]); setCurrent(null);
    if (echo) setPMsgs((x) => [...x, pm("user", "Let me change a few things")]);
    aiNext(b, ans, "No problem. Let's go through it together.");
  }

  function editAnswer(q: Q) {
    log("Planner edit", `Went back to change: ${q}`);
    const ans = new Set(ref.current.answered);
    ans.delete(q);
    // Once there's a draft, editing an answer leads back to "Update my itinerary".
    if (ref.current.trip.slots.length) ans.delete("review");
    ref.current.answered = ans; ref.current.current = q;
    setAnswered([...ans]); setCurrent(q); setPlanPhase("asking");
    const label = STRIP.find((x) => x.q === q)?.label.toLowerCase() ?? "that";
    setPMsgs((x) => [...x, pm("ai", `Sure, let's change ${q === "confirm" ? "the basics" : label}.`), pm("ai", askQ(q, ref.current.brief), { q })]);
  }

  // Typed answers. Text is read as an answer to the question on screen first, and can also fill other
  // questions at once ("July, 2 weeks, flying from Sydney"). If it still isn't understood, the planner says
  // so, gives an example, and asks the question again with its options.
  const TYPE_EXAMPLE: Record<Q, string> = {
    confirm: "yes, that's right", when: "two weeks in late April", where: "Tokyo, Kyoto and Osaka", who: "me, my wife and two kids", ages: "8 and 12",
    surprise: "yes, it's a surprise", flights: "business from Sydney", stays: "ryokans and design hotels", bath: "yes please", interests: "food, temples and hiking",
    pace: "relaxed", budget: "around $20k each", musts: "no early flights", review: "build it",
  };

  /** A sentence explaining a closest-option choice or an assumption, set by interpret() for the reply. */
  let interpretNote = "";
  /** Answers the planner didn't understand, per question, so it never loops: the second miss is kept as a note. */
  const misses = useRef(new Map<Q, number>());

  function interpret(q: Q, text: string, b: Brief): Partial<Brief> | "yes" | "no" | null {
    interpretNote = "";
    const t = text.toLowerCase().trim();
    const yes = /^(yes|yeah|yep|yup|sure|correct|right|that'?s right|sounds (good|great)|ok(ay)?|perfect|great|looks (good|great)|all good|go ahead|do it|please)\b/.test(t);
    const no = /^(no|nope|nah|not really|no thanks)\b/.test(t);
    const r = read(text);
    const fac = (l: string) => r.facets.find((f) => f.label === l);
    switch (q) {
      case "confirm": return yes ? "yes" : no || /\b(change|wrong|not right|incorrect)\b/.test(t) ? "no" : null;
      case "review": return yes || /\b(build|create|make) (it|my|the)|\bready\b|\blet'?s go\b/.test(t) ? "yes" : null;
      case "when": {
        const p: Partial<Brief> = {};
        if (fac("When")) p.month = r.brief.month;
        if (/christmas|xmas|new year/.test(t)) p.month = "December";
        else if (/easter/.test(t)) p.month = "April";
        else if (/golden week/.test(t)) p.month = "May";
        else if (/school holidays?/.test(t) && !p.month) { interpretNote = `School holiday dates vary, so I've added a note for ${adv()} to check.`; }
        if (fac("Length")) p.nights = r.brief.nights;
        if (/flexib/.test(t)) p.flexible = true;
        return Object.keys(p).length ? p : null;
      }
      case "where": {
        const all: [RegExp, City][] = [[/\bhokkaido|niseko|sapporo|furano|\bski|snow|powder|winter sports/, "Hokkaido"], [/\bhakone|fuji|onsen|hot spring|mountain/, "Hakone"], [/\bkyoto|nara|temple|tradition|geisha|garden/, "Kyoto"], [/\bosaka|kobe|universal|street food|theme park/, "Osaka"], [/\bhiroshima|miyajima|histor|torii/, "Hiroshima"], [/\bokinawa|kerama|beach|warm|tropic|island|snorkel|sun\b/, "Okinawa"]];
        const ski = /\bski|snowboard|powder|winter sports/.test(t) ? { ski: true } : {};
        if (/\b(all of (them|it)|everywhere|all six|the lot|(wherever|whatever|where) you('d)? (recommend|suggest|think)|your (pick|call|choice|recommendation)|up to you|you choose|you decide|surprise me|not sure|no idea|don'?t know)\b/.test(t)) {
          const places = suggestPlaces({ ...b, ...ski });
          interpretNote = `For ${b.nights} nights I'd suggest ${places.length + 1} places, so you're not always packing: ${["Tokyo", ...places.map(placeLabel)].join(", ").replace(/, ([^,]*)$/, " and $1")}. You can change them any time from the bar at the top.`;
          return { places, ...ski };
        }
        if (/\b(just|only) tokyo\b|^tokyo$/.test(t)) return { places: [] };
        if (/\bclassic\b/.test(t)) return { places: DEFAULT_BRIEF.places };
        const named = all.filter(([re]) => re.test(t)).map(([, c]) => c);
        if (!named.length) return yes ? { places: b.places } : null;
        return { places: /\b(add|also|plus|too|as well)\b/.test(t) ? [...new Set([...b.places, ...named])] : named, ...ski };
      }
      case "who": {
        const who = fac("Who");
        const a = t.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+adults?\b/); const k = t.match(/\b(\d+|one|two|three|four|five|six)\s+(kids?|children|child|teens?|teenagers)\b/);
        const N: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }; const n = (w: string) => (/^\d+$/.test(w) ? +w : N[w] ?? 0);
        const p: Partial<Brief> = {};
        if (a) p.adults = Math.min(20, Math.max(1, n(a[1])));
        if (k) p.children = Math.min(10, n(k[1]));
        if (!a && who && who.value !== "Friends") { p.adults = r.brief.adults; p.children = r.brief.children; }
        if (!a && !who && /\b(me and my|my (wife|husband|partner)|the two of us|two of us|couple)\b/.test(t)) p.adults = 2;
        if (/\b(just me|only me|myself|solo)\b/.test(t)) p.adults = 1;
        if (fac("Occasion")) p.occasion = r.brief.occasion;
        if (!a && !k && /\bfamily\b/.test(t) && !/\d|two|three|four|five/.test(t)) interpretNote = `I've assumed 2 adults and 2 children. If that's not right, tell me, for example “2 adults and 3 kids”.`;
        if (/\bfriends|mates|group\b/.test(t) && !a && !p.adults) return null;
        return Object.keys(p).length ? p : null;
      }
      case "ages": {
        const nums = (t.match(/\d+/g) ?? []).map(Number); const out: string[] = nums.map((x) => (x < 5 ? "Under 5" : x < 12 ? "5–11" : "12–17"));
        if (!out.length && /teen/.test(t)) out.push("12–17"); if (!out.length && /toddler|baby/.test(t)) out.push("Under 5");
        if (!out.length) return null;
        while (out.length < b.children) out.push(out[out.length - 1]);
        return { childAges: out.slice(0, b.children) };
      }
      case "surprise": return yes || (/surprise/.test(t) && !/\bnot\b/.test(t)) ? { surprise: true } : no || /\b(together|not a surprise)\b/.test(t) ? { surprise: false } : null;
      case "bath": return yes || /\b(private|in.?room|own) (onsen|bath)\b/.test(t) ? { bath: true } : no || /\b(not needed|shared|don'?t need)\b/.test(t) ? { bath: false } : null;
      case "flights": {
        const p: Partial<Brief> = {};
        const from = ORIGINS.find((o) => t.includes(o.toLowerCase()));
        const anyCity = !from && text.match(/\bfrom\s+([A-Za-z][A-Za-z .'-]{2,24}?)(?=[,.!?]|\s+(in|on|and|with|flying|business|economy|first|premium)\b|$)/i);
        if (from) p.from = from; else if (anyCity) { p.from = anyCity[1].trim().replace(/\b\w/g, (c) => c.toUpperCase()); interpretNote = `${Adv()} will find the best connection from ${p.from}.`; }
        if (/premium/.test(t)) p.cabin = "Premium economy"; else if (/\bfirst\b/.test(t)) p.cabin = "First"; else if (/business/.test(t)) p.cabin = "Business";
        else if (/\beconomy|cheapest|cheap seats|coach\b/.test(t)) { p.cabin = "Premium economy"; interpretNote = `${interpretNote ? interpretNote + " " : ""}Premium economy is the closest option here, so I've used that and added a note about “economy” for ${adv()}.`; }
        if (/own flights|book (my|our) own|have (our |my )?flights|points|already booked/.test(t)) p.ownFlights = true; else if (p.from || p.cabin) p.ownFlights = false;
        return Object.keys(p).length ? p : null;
      }
      case "stays": {
        const styles = ([[/grand|luxury hotel|aman|peninsula|five.?star|5.?star|classic|big hotel|fancy|full service/, "Grand hotels"], [/ryokan|onsen|traditional|tatami|japanese style|local/, "Ryokans & onsens"], [/design|modern|boutique|architect|new|cool|trendy|stylish|apartment|airbnb/, "Design-led"], [/secluded|quiet|retreat|villa|private|hidden|garden|nature|peaceful|romantic/, "Hidden retreats"]] as [RegExp, string][]).filter(([re]) => re.test(t)).map(([, x]) => x);
        if (/apartment|airbnb|family room|connecting|kitchen/.test(t)) interpretNote = `I've added a note for ${adv()}: “${text.trim()}”. They can arrange it.`;
        if (styles.length) return { stayStyle: styles };
        return /\b(anything|surprise me|don'?t mind|no preference|whatever|not sure|no idea|don'?t know|unsure|either|any)\b/.test(t) ? { stayStyle: [] } : null;
      }
      case "interests": {
        const loves = ([[/food|eat|dining|restaurant|sushi|foodie|sake|wine|whisky|drink|bars?\b|nightlife|cook/, "Food"], [/culture|temple|history|tradition|shrine|sumo|kimono|geisha|tea/, "Culture"], [/nature|hik|outdoor|garden|walk|mountain|ski|snow|beach|snorkel|wildlife|animal/, "Nature"], [/onsen|hot spring|spa|wellness|relax/, "Onsen"], [/\bart\b|museum|galler/, "Art"], [/design|architect/, "Design"], [/shop|fashion|market/, "Shopping"]] as [RegExp, Interest][]).filter(([re]) => re.test(t)).map(([, x]) => x);
        const extra = /theme park|disney|universal|nightlife|\bbars?\b|sake|sumo|ski|snorkel|aquarium|tea ceremony|kimono/.test(t);
        if (extra) interpretNote = `I'll add experiences for “${text.trim()}” where I can, and I've added a note for ${adv()}.`;
        if (loves.length || extra) return { interests: loves.length ? loves : b.interests, musts: extra ? [...b.musts, ["must", text.trim()]] : b.musts, ...(/\bski|snowboard/.test(t) ? { ski: true } : {}) };
        return /\b(everything|anything|bit of everything|all of it)\b/.test(t) ? { interests: [] } : null;
      }
      case "pace": return /\bnot (too |very )?(busy|packed|full|rushed)|\bslow|relax|easy|chill|unhurried|lazy|downtime|free time/.test(t) ? { pace: "Relaxed" } : /\bfull\b|packed|busy|lots|everything|action/.test(t) ? { pace: "Full" } : /balanc|mix|moderate|in between|medium|middle/.test(t) ? { pace: "Balanced" } : null;
      case "budget": {
        const raw = parseBudget(text, b.adults + b.children, 0);
        if (raw !== null && raw < BUDGET_MIN) { interpretNote = `Trips in this planner start from about $8,000 per person, so I've started there. ${Adv()} can find ways to stretch it further.`; return { budget: BUDGET_MIN }; }
        const v = parseBudget(text, b.adults + b.children); if (v !== null) return { budget: v };
        if (/whatever it costs|no limit|unlimited|money('?s)? no object|sky'?s the limit|best of everything|spare no expense|don'?t care about (the )?(cost|price|money)/.test(t)) { interpretNote = "I'll plan the very best, and show you the price as we go."; return { budget: BUDGET_MAX }; }
        if (/as cheap as|cheapest|budget|low|tight|not much|affordable/.test(t)) { interpretNote = `I've started at about $8,000 pp. ${Adv()} can find ways to stretch it further.`; return { budget: BUDGET_MIN }; }
        if (/mid|moderate|middle|average|reasonable/.test(t)) return { budget: 18000 };
        return /not sure|no idea|don'?t know|flexible|guide|unsure|no budget/.test(t) ? { budget: null } : null;
      }
      case "musts":
        if (/^(no|nope|nah|no thanks|nothing|none|that'?s (it|all)|all good)[.!]?$/.test(t) || /\b(build( it| my)?|go ahead|nothing else|i'?m done|let'?s go)\b/.test(t)) return { musts: b.musts };
        return { musts: [...b.musts, [/\b(no|not|don'?t|avoid|never|without)\b/.test(t) ? "no" : "must", text.trim()]] };
    }
  }

  function planText(text: string) {
    if (!text.trim()) return;
    if (planPhase === "ready") { ask(text); return; }
    if (planPhase === "building") return;
    log("Planner typed", `${ref.current.current ?? ""}: ${text.trim()}`);
    setPMsgs((x) => [...x, pm("user", text)]);
    const cur = ref.current.current;
    const t = text.toLowerCase();
    const r = read(text);
    const b: Brief = { ...ref.current.brief };
    const ans = new Set(ref.current.answered);
    const got: string[] = [];
    const has = (l: string) => r.facets.some((f) => f.label === l);

    // 1. The question on screen.
    let res = cur ? interpret(cur, text, b) : null;
    let partial = "";
    // "When" needs a month: if only a length was given, keep it and ask for the month.
    if (cur === "when" && res && typeof res === "object" && !res.month && res.nights) { b.nights = res.nights; partial = `Got it, ${res.nights} nights. Which month would you like to go?`; res = null; }
    if (cur === "confirm" && res === "no") { changeBasics(false); return; }
    if (cur === "review" && res === "yes") { answer("review", {}, false); return; }
    let answeredCur = false;
    if (cur && res && typeof res === "object") { Object.assign(b, res); ans.add(cur); answeredCur = true; }
    if (cur === "confirm" && res === "yes") { ans.add("confirm"); answeredCur = true; }

    // 2. Anything else the text happens to say.
    if (cur !== "when") {
      // Only an explicitly named month changes the month (not words like "snow" or "spring").
      if (has("When") && new RegExp(`\\b${r.brief.month.toLowerCase()}\\b`).test(t)) { b.month = r.brief.month; got.push(b.month); }
      if (has("Length")) { b.nights = r.brief.nights; got.push(`${b.nights} nights`); }
      if (has("When") && has("Length")) ans.add("when");
    }
    if (has("Occasion") && cur !== "who") { b.occasion = r.brief.occasion; got.push(b.occasion!.toLowerCase()); }
    if (cur !== "who" && has("Who") && r.facets.find((f) => f.label === "Who")?.value !== "Friends" && SAYS_HOW_MANY.test(t)) { b.adults = r.brief.adults; b.children = r.brief.children; ans.add("who"); got.push(travellersLabel(b).toLowerCase()); }
    if (cur !== "flights" && has("From")) { b.from = r.brief.from; got.push(`flying from ${b.from}`); }
    if (cur !== "where" && has("Places")) { b.places = r.brief.places; ans.add("where"); got.push(["Tokyo", ...b.places.map(placeLabel)].join(", ")); }
    if (cur !== "interests" && cur !== "stays" && has("Loves")) { b.interests = [...new Set([...b.interests, ...r.brief.interests])]; ans.add("interests"); got.push(r.brief.interests.join(", ").toLowerCase()); }
    if (cur !== "pace" && has("Pace")) { b.pace = r.brief.pace; ans.add("pace"); got.push(`a ${b.pace.toLowerCase()} pace`); }
    if (cur !== "flights" && /own flights|book (my|our) own|have flights|points flights/.test(t)) { b.ownFlights = true; ans.add("flights"); got.push("your own flights"); }
    if (cur !== "budget") { const money = parseBudget(text, b.adults + b.children); if (money !== null) { b.budget = money; ans.add("budget"); got.push(`about $${b.budget.toLocaleString("en-AU")} pp`); } }
    if (/\b(just build|build it now|skip the rest|that'?s all|just plan)\b/.test(t)) ORDER.filter((q) => q !== "review" && applies(q, b)).forEach((q) => ans.add(q));

    ref.current.brief = b; ref.current.answered = ans;
    setBrief(b); setAnswered([...ans]);
    if (answeredCur) { ref.current.current = null; setCurrent(null); }

    // The second answer to the same question that still isn't understood: keep it as a note and move on.
    if (cur && !answeredCur && !got.length && !partial) {
      const n = (misses.current.get(cur) ?? 0) + 1; misses.current.set(cur, n);
      if (n >= 2) {
        ans.add(cur); answeredCur = true; ref.current.answered = ans; setAnswered([...ans]); ref.current.current = null; setCurrent(null);
        note(`Typed in the planner: “${text.trim()}”`, "you");
        aiNext(b, ans, `No problem. I've added a note for ${adv()}: “${text.trim()}”, and used ${cur === "confirm" ? "your search details" : `“${summary(cur, b)}”`} for now. You can change it any time from the bar at the top.`);
        return;
      }
    }

    let reply: string;
    if (partial) {
      reply = partial;
    } else if (answeredCur) {
      const said = cur ? summary(cur, b) : "";
      const a = cur ? ack(cur, b) : null;
      reply = `Got it: ${cur === "confirm" ? "your search details are right" : said}${got.length ? `, plus ${got.join(", ")}` : ""}.${interpretNote ? ` ${interpretNote}` : a ? ` ${a}` : ""}`;
      if (interpretNote && /noted|a note/.test(interpretNote)) note(`Typed in the planner: “${text.trim()}”`, "you");
    } else if (got.length) {
      reply = `Got it: ${got.join(", ")}. I've updated your brief, so I'll skip what you've already told me.`;
    } else {
      note(`Typed in the planner: “${text.trim()}”`, "you");
      reply = `I didn't quite catch that${cur ? `. You can tap an option below, or type something like “${TYPE_EXAMPLE[cur]}”` : ""}. I've also added a note for ${adv()}.`;
    }
    aiNext(b, ans, reply);
  }


  /** A fresh itinerary for the brief, keeping what the participant chose: swapped hotels/flights,
      and experiences they added or removed. */
  function keepChoices(t: Trip, b: Brief): Trip {
    const c = choices.current;
    const slots = t.slots
      .map((sl) => { const g = byId(sl.productId).group; return c.groups.has(g) ? { ...sl, productId: c.groups.get(g)! } : sl; })
      .filter((sl) => !c.removed.has(sl.productId));
    for (const a of c.added) if (!slots.some((sl) => sl.productId === a.productId)) slots.push({ key: slotKey(), productId: a.productId, day: Math.min(a.day, b.nights) });
    return { slots };
  }

  function buildItinerary(b: Brief) {
    const updating = ref.current.trip.slots.length > 0;
    setPlanPhase("building");
    setPTyping(true);
    later(600, () => { setPTyping(false); setPMsgs((x) => [...x, pm("ai", updating ? "Updating your itinerary to match your new brief." : "Building your itinerary from real TA flights, hotels, tours and experiences.", { kind: "build" })]); });
    later(updating ? 3600 : 5600, () => {
      let t = buildTrip(b);
      if (updating) {
        t = keepChoices(t, b);
        // A rebuilt itinerary is a fresh starting point: earlier undos would bring back the old brief.
        stack.current = []; setUndoStack([]);
        note(`Updated the itinerary: ${b.nights} nights, ${b.month}, ${travellersLabel(b).toLowerCase()}`, "you");
      } else { setChanges([]); stack.current = []; setUndoStack([]); }
      ref.current.trip = t;
      setTrip(t); setAskMsgs([]);
      setPMsgs((x) => [...x, pm("ai", updating
        ? `Your itinerary is updated: ${b.nights} nights, ${tripTitle(b)}. I've kept the hotels, flights and experiences you chose.`
        : `Your ${b.nights}-night draft is ready: ${tripTitle(b)}. Every part can be changed, here or in the itinerary.`, { kind: "ready" })]);
      setPlanPhase("ready");
    });
  }

  /** Japan page FAB: straight into the trip planner, skipping search. */
  function planFromJapanPage() {
    const r = read("Japan");
    clearSearch(); setPMsgs([]); setPlannerFrom("japan");
    startPlanningFrom(r);
  }

  function startPlanningFrom(r: Reading) {
    resetTrip();
    setScreen("handover");
    setPlanFor(r.brief.raw);
    later(3200, () => {
      const { msgs, ans } = opening(r);
      setConversation([...msgs, pm("ai", askQ("confirm", r.brief), { q: "confirm" })], ans, "confirm", r.brief);
      setScreen("planner");
    });
  }

  /** Prototype nav: build a conversation up to a given question. */
  function seed(upTo: Q | "built") {
    const r = read(SAMPLE);
    let b: Brief = { ...r.brief };
    const { msgs, ans } = opening(r);
    let n = nextQ(b, ans);
    while (n && n !== upTo) {
      msgs.push(pm("ai", askQ(n, b), { q: n }));
      b = { ...b, ...(DEMO[n] ?? {}) };
      msgs.push(pm("user", summary(n, b)));
      const a = ack(n, b);
      if (a && n !== "review") msgs.push(pm("ai", a));
      ans.add(n);
      n = nextQ(b, ans);
    }
    setPlanFor(SAMPLE); setQuery(SAMPLE); setReading(r);
    if (upTo === "built") {
      msgs.push(pm("ai", "Building your itinerary from real TA flights, hotels, tours and experiences.", { kind: "build" }));
      msgs.push(pm("ai", `Your ${b.nights}-night draft is ready: ${tripTitle(b)}. Every part can be changed, here or in the itinerary.`, { kind: "ready" }));
      const t = buildTrip(b);
      ref.current.trip = t; setTrip(t); setChanges([]);
      setConversation(msgs, ans, null, b, "ready");
      return b;
    }
    const q = n ?? "review";
    msgs.push(pm("ai", askQ(q, b), { q }));
    setConversation(msgs, ans, q, b);
    return b;
  }

  function swap(key: string, productId: string, reason: string | undefined, by: Change["by"] = "you") {
    const slot = ref.current.trip.slots.find((s) => s.key === key);
    if (!slot) return;
    const from = byId(slot.productId).title, to = byId(productId).title;
    const k = byId(productId).kind;
    if (k === "stay" || k === "flight") choices.current.groups.set(byId(productId).group, productId);
    else { choices.current.removed.add(slot.productId); choices.current.added.push({ productId, day: slot.day }); }
    const next = { slots: ref.current.trip.slots.map((s) => (s.key === key ? { ...s, productId } : s)) };
    ref.current.trip = next;
    setTrip(next);
    note(`Swapped ${from} for ${to}`, by, reason);
    flash(key);
  }
  function remove(key: string) {
    const slot = ref.current.trip.slots.find((s) => s.key === key);
    if (!slot) return;
    choices.current.removed.add(slot.productId);
    choices.current.added = choices.current.added.filter((a) => a.productId !== slot.productId);
    const next = { slots: ref.current.trip.slots.filter((s) => s.key !== key) };
    ref.current.trip = next;
    setTrip(next);
    note(`Removed ${byId(slot.productId).title}`, "you");
    showToast(`Removed ${byId(slot.productId).title}. Your advisor will see this.`);
  }
  function add(productId: string, day: number, by: Change["by"] = "you", reason?: string) {
    const key = slotKey();
    choices.current.added.push({ productId, day }); choices.current.removed.delete(productId);
    const next = { slots: [...ref.current.trip.slots, { key, productId, day }] };
    ref.current.trip = next;
    setTrip(next);
    note(`Added ${byId(productId).title} on day ${day}`, by, reason);
    flash(key);
  }
  function setPace(pace: Pace, by: Change["by"] = "you") {
    if (ref.current.brief.pace === pace) return;
    const b = { ...ref.current.brief, pace };
    const t = repace(ref.current.trip, b);
    ref.current.brief = b; ref.current.trip = t;
    setBrief(b); setTrip(t);
    note(`Changed the pace to ${pace.toLowerCase()}`, by);
  }

  // Ask AI on the itinerary. A stand-in for the real AI: it understands common requests and changes the
  // trip for real; anything it can't do is noted for the advisor (and logged), rather than a dead end.
  function ask(text: string) {
    setOverlay({ type: "ask" });
    if (!text.trim()) return;
    log("Asked AI", text.trim());
    setAskMsgs((x) => [...x, m("user", text)]);
    setAiTyping(true);
    later(1300, () => {
      setAiTyping(false);
      // A typed yes or no answers an open "Shall I…?" question. Anything else closes it.
      if (pending.current) {
        if (/^(yes|yeah|yep|yup|sure|ok(ay)?|please|go ahead|do it|sounds good)\b/i.test(text.trim())) { answerConfirm(true, false); return; }
        if (/^(no|nope|nah|don'?t|leave it|keep it)\b/i.test(text.trim())) { answerConfirm(false, false); return; }
        closeConfirm("closed");
      }
      runTracked(`Asked: “${text.trim()}”`, () => respond(text));
    });
  }

  /** A change waiting for the participant's yes or no. */
  const pending = useRef<{ label: string; run: () => void } | null>(null);
  /** Replies queued while an action runs, so they can be dropped if the action is reverted. */
  const outbox = useRef<Msg[] | null>(null);
  /** Set by the only path allowed to change who's travelling: an explicit request. */
  const whoAllowed = useRef(false);
  const askReply = (msg: string, card?: Card) => { const x = m("ai", msg, card); if (outbox.current) outbox.current.push(x); else setAskMsgs((y) => [...y, x]); };

  function closeConfirm(state: "yes" | "no" | "closed") {
    pending.current = null;
    setAskMsgs((x) => x.map((y) => (y.card?.type === "confirm" && y.card.state === "open" ? { ...y, card: { ...y.card, state } } : y)));
  }
  function answerConfirm(yes: boolean, echo = true) {
    const p = pending.current;
    if (!p) return;
    closeConfirm(yes ? "yes" : "no");
    if (echo) setAskMsgs((x) => [...x, m("user", yes ? "Yes please" : "No, leave it")]);
    if (!yes) { askReply("No problem. I've left your trip as it is."); return; }
    runTracked(p.label, p.run, true);
  }

  /** Runs one Ask AI action, then checks the trip still makes sense. If who's travelling changed without being
      asked for, the change is reverted and the request is noted for the advisor instead. */
  function runTracked(label: string, fn: () => void, confirmed = false) {
    const before = ref.current.brief;
    const logLength = ref.current.changes.length;
    whoAllowed.current = confirmed && whoAllowed.current;
    outbox.current = [];
    const id = track(label, fn);
    const queued = outbox.current; outbox.current = null;
    const after = ref.current.brief;
    if (id !== null && (after.adults !== before.adults || after.children !== before.children) && !whoAllowed.current) {
      const cp = stack.current[stack.current.length - 1];
      stack.current = stack.current.slice(0, -1); setUndoStack(stack.current); restore(cp);
      setChanges((c) => c.slice(0, logLength));
      const said = label.replace(/^Asked: /, "");
      note(`Asked for: ${said}`, "you");
      setAskMsgs((x) => [...x, m("ai", `I wasn't sure what to change, so I've left your trip as it was and added a note for ${adv()}: ${said}.`)]);
      return;
    }
    whoAllowed.current = false;
    setAskMsgs((x) => {
      const out = [...x, ...queued];
      if (id === null) return out;
      for (let i = out.length - 1; i >= x.length; i--) { const c = out[i].card; if (c?.type === "update") { out[i] = { ...out[i], card: { ...c, undoId: id } }; break; } }
      return out;
    });
  }

  // Experiences people ask for by name. Whole words only, so e.g. "hotel" never reads as "hot".
  const NAMED: [RegExp, string][] = [
    [/\bomakase\b|\bsushi counter\b/, "x-omakase"], [/\bsushi(-| )?making\b|\bmake sushi\b/, "c-vi-sushi"], [/\bsake\b/, "x-sake"], [/\bteamlab\b|\bdigital art\b/, "x-teamlab"],
    [/\bsumo\b/, "x-sumo"], [/\bkimono\b/, "x-kimono"], [/\btea ceremony\b|\bmatcha\b|\bmaiko\b|\bgeisha\b/, "x-tea"], [/\bnara\b|\bdeer\b/, "x-nara"], [/\bbamboo\b|\barashiyama\b/, "x-bamboo"],
    [/\bfushimi\b|\binari\b|\btorii\b/, "x-inari"], [/\bgion\b/, "x-gion"], [/\bcooking class\b|\bcook(ing)?\b/, "x-cooking"], [/\bzen\b|\bmeditat\w*|\bmonks?\b/, "x-zen"], [/\bknife\b|\bnishiki\b/, "x-knife"],
    [/\btsukiji\b|\bfish market\b|\bfood market\b/, "x-tsukiji"], [/\barchitect\w*|\bdesign walk\b|\bomotesando\b/, "x-design"], [/\bropeway\b|\bowakudani\b|\bvolcan\w*/, "x-ropeway"],
    [/\bpola\b|\bart museum\b/, "x-pola"], [/\blake ashi\b|\bopen-air museum\b/, "x-ashi"], [/\bmoss\b|\btemples?\b/, "x-moss"], [/\bkikunoi\b|\bkaiseki dinner\b|\bmichelin\b/, "x-kikunoi"],
    [/\bnight ?life\b|\bbars\b|\bgolden gai\b|\bafter dark\b/, "x-tokyo-night"], [/\bonsen day\b|\bday pass\b/, "c-vi-onsen"],
    [/\bdisney\w*/, "x-disneysea"], [/\buniversal( studios)?\b|\busj\b|\bnintendo\b|\bharry potter\b/, "x-usj"], [/\bdotonbori\b|\bstreet food\b/, "x-dotonbori"],
    [/\bosaka castle\b/, "x-osaka-castle"], [/\bkobe beef\b|\bteppanyaki\b|\bwagyu\b/, "x-kobe-beef"], [/\bpeace (memorial|park|museum)\b|\batomic bomb\b/, "x-peace-park"],
    [/\bfloating torii\b|\bitsukushima\b/, "x-miyajima-boat"], [/\bokonomiyaki\b/, "x-okonomiyaki"], [/\bski (lessons?|school)\b|\blearn to ski\b/, "x-ski-school"],
    [/\b(ski|powder) guide\b|\bbackcountry\b/, "x-ski-guide"], [/\bswans?\b/, "x-swans"], [/\blavender\b/, "x-furano"], [/\botaru\b|\bwhisky\b/, "x-otaru"],
    [/\bsnorkel\w*|\breefs?\b|\bturtles?\b/, "x-kerama"], [/\baquarium\b|\bwhale sharks?\b|\bchuraumi\b/, "x-churaumi"], [/\bshuri\b|\bryukyu\b/, "x-shuri"],
    [/\bhimeji\b/, "x-himeji"], [/\brabbits?\b|\bokunoshima\b/, "x-okunoshima"], [/\barima\b/, "x-arima"], [/\bumeda\b|\bsky building\b/, "x-umeda"],
    [/\bkaiyukan\b/, "x-kaiyukan"], [/\bkushikatsu\b|\bshinsekai\b/, "x-shinsekai"], [/\bhakone shrine\b/, "x-hakone-shrine"], [/\bglass (forest|museum)\b/, "x-glass-forest"],
    [/\bmount misen\b|\bmisen\b/, "x-misen"], [/\bshukkeien\b|\bhiroshima castle\b/, "x-shukkeien"], [/\bsaijo\b/, "x-saijo"], [/\bmanzamo\b/, "x-manzamo"],
    [/\bgyokusendo\b|\bcaves?\b/, "x-okinawa-world"], [/\byanbaru\b/, "x-yanbaru"], [/\bhakodate\b/, "x-hakodate"], [/\bgoryokaku\b/, "x-goryokaku"],
    [/\bjozankei\b|\bautumn leaves\b/, "x-jozankei"], [/\bshikotsu\b|\blake toya\b/, "x-shikotsu"], [/\bramen\b/, "x-sapporo-food"],
  ];
  // Places the prototype can't plan yet (noted for the advisor), and places it can add to the route.
  const ELSEWHERE = /\b(kanazawa|takayama|shirakawa(-go)?|nagoya|fukuoka|kyushu|nagasaki|nikko|tohoku|shikoku|seoul|korea|china|hong kong|taiwan)\b/;
  const PLACE_WORDS: [RegExp, City][] = [
    [/\b(osaka|kobe)\b/, "Osaka"], [/\b(hiroshima|miyajima)\b/, "Hiroshima"], [/\b(hokkaido|niseko|sapporo|furano|ski|skiing|snowboard\w*)\b/, "Hokkaido"],
    [/\b(okinawa|kerama|beach(es)?)\b/, "Okinawa"], [/\bhakone\b/, "Hakone"], [/\bkyoto\b/, "Kyoto"],
  ];
  const LOVES: [RegExp, Interest][] = [[/\b(food|foodie|eat|eating|dining|restaurants?)\b/, "Food"], [/\b(culture|cultural|history|historic)\b/, "Culture"], [/\b(nature|outdoors?|hik\w*|gardens?)\b/, "Nature"], [/\b(art|galler\w*|museums?)\b/, "Art"], [/\b(design|architecture)\b/, "Design"], [/\bshop\w*/, "Shopping"], [/\b(onsens?|hot springs?)\b/, "Onsen"]];
  const NUM_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, couple: 2, few: 3 };
  const numOf = (w: string) => (/^\d+$/.test(w) ? +w : NUM_WORDS[w] ?? 0);

  function respond(text: string) {
    const t = text.toLowerCase();
    const { trip: tr, brief: b } = ref.current;
    const has = (id: string) => tr.slots.some((s) => s.productId === id);
    const slotOf = (group: string) => tr.slots.find((s) => byId(s.productId).group === group);
    const reply = askReply;
    /** Big changes (who's coming, dates, the route) are checked with the participant first. */
    const confirmFirst = (question: string, label: string, run: () => void, yes = "Yes please", no = "No, leave it") => {
      pending.current = { label, run };
      reply(question, { type: "confirm", yes, no, state: "open" });
    };
    const pp = () => totals(ref.current.trip, ref.current.brief).pp;
    const removing = /\b(remove|drop|skip|cancel|take out|get rid|delete|no more|don't want|do not want|without|fewer|less)\b/.test(t);
    const route = legs(b.nights, b.places, b.boost);
    const dayFor = (id: string) => { const p = byId(id); const leg = route.find((l) => l.city === p.city) ?? route[0]; return Math.min(leg.first + 1, leg.first + Math.max(0, leg.nights - 1)) || leg.first; };
    const familyFriendly = /\b(family|kid|child|children)[- ]friendly\b|\bfor (the )?(kids|children)\b|\bsuit(able)? (for )?(the )?(kids|children)\b/.test(t);

    // Rebuild the trip for a new brief, keeping the participant's own choices.
    const rebuild = (nb: Brief) => { const next = keepChoices(buildTrip(nb), nb); ref.current.brief = nb; ref.current.trip = next; setBrief(nb); setTrip(next); };
    const routeNames = (bb: Brief) => legs(bb.nights, bb.places, bb.boost).map((x) => `${placeLabel(x.city)} ${x.nights}`).join(" · ");

    // 1. Places the prototype can't plan yet.
    const place = t.match(ELSEWHERE);
    if (place && !removing) {
      const where = place[0].replace(/\b\w/g, (c) => c.toUpperCase());
      note(`Asked for: “${text.trim()}”`, "you");
      reply(`I can't add ${where} to this draft myself yet, so I've added a note for ${adv()}: “${text.trim()}”. ${Adv()} can build it into your trip when they check it.`, { type: "handoff" });
      return;
    }

    // 2. Common questions (before anything that changes the trip).
    if (/\b(rainy|rain(ing|s)?|wet|humid\w*|typhoons?|monsoon|tsuyu|storms?)\b/.test(t) && !/\b(add|book|remove|change)\b/.test(t)) {
      const named = MONTHS.find((x) => new RegExp(`\\b${x.toLowerCase()}\\b`).test(t)); const month = named ?? b.month;
      const mi = MONTHS.indexOf(month); const okinawa = route.some((x) => x.city === "Okinawa"); const hokkaido = route.some((x) => x.city === "Hokkaido");
      const msg = mi === 5 ? `Yes. June is rainy season (tsuyu) in most of Japan, from early June to mid-July: warm and humid, with showers most days rather than all-day rain.${okinawa ? " Okinawa's rainy season starts earlier and is usually over by late June." : ""}${hokkaido ? " Hokkaido barely has one, so it's a good escape." : ""} Gardens and temples look their best in the rain, and ${adv()} can plan indoor options for the wettest days.`
        : mi === 6 ? `Early July is the end of rainy season in most of Japan, then it turns hot and humid, around 25–33°C.${okinawa ? " July to September is also typhoon season in Okinawa, so a flexible beach day helps." : ""}`
        : [7, 8].includes(mi) ? `${month} is hot and humid, around 25–33°C, with the odd heavy shower. It's typhoon season too, mostly in ${okinawa ? "Okinawa and " : ""}the south, so ${adv()} will build in some flexibility.`
        : mi === 4 ? `May is mostly dry and mild. Rainy season usually starts in early June${okinawa ? ", and a little earlier in Okinawa, from mid-May" : ""}.`
        : `${month} isn't rainy season. Japan's rainy season runs from early June to mid-July. Expect the odd shower, and ${adv()} will send a packing guide with your quote.`;
      reply(named && named !== b.month ? `${msg} Your trip is in ${b.month}. Tell me if you'd like to change it, for example “go in ${named} instead”.` : msg); return;
    }
    if (/\b(weather|temperature|climate)\b|\bwhat (to|should (i|we)) (wear|pack)\b|\b(will|is|does) it (rain|snow|be (cold|hot|warm))\b|\bhow (cold|hot|warm)\b/.test(t)) { reply(`In ${b.month}, ${/^(Dec|Jan|Feb)/.test(b.month) ? "it's cold, around 2–10°C in Tokyo and Kyoto, with snow in Hakone" : /^(Mar|Apr|May)/.test(b.month) ? "it's mild, around 10–22°C, perfect for walking" : /^(Jun|Jul|Aug)/.test(b.month) ? "it's hot and humid, around 25–33°C, with rain in June and July" : "it's comfortable, around 12–25°C, with crisp autumn days"}. Your advisor will send a packing guide with your quote.`); return; }
    if (/\b(visa|passport)\b/.test(t)) { reply("Australian passport holders don't need a visa for tourist stays in Japan of up to 90 days. Your passport should be valid for the whole trip. Your advisor will confirm the latest entry requirements."); return; }
    if (/\b(money|yen|currency|cash|tipping|tip)\b/.test(t)) { reply("Japan uses the yen. Cards are widely accepted, but carry some cash for small shops and temples. Tipping isn't expected and can cause confusion, so there's no need to tip."); return; }
    if (/\b(power|plugs?|adapt(e|o)rs?)\b/.test(t)) { reply("Japan uses type A plugs (two flat pins) at 100V. Bring an adapter. Most phone and laptop chargers work fine."); return; }

    // 3. Family friendly.
    if (familyFriendly) {
      const out = tr.slots.filter((s) => ADULTS_ONLY.has(s.productId));
      out.forEach((s) => remove(s.key));
      const ins: string[] = [];
      for (const s of out) { const city = byId(s.productId).city; const alt = [...FAMILY_FAVOURITES].map(byId).find((p) => p && p.city === city && !has(p.id) && !ins.includes(p.title)); if (alt) { add(alt.id, s.day, "ai", "Asked for family-friendly"); ins.push(alt.title); } }
      if (!out.length) { const extra = [...FAMILY_FAVOURITES].map(byId).find((p) => p && PRODUCTS.includes(p) && !has(p.id)); if (extra) { add(extra.id, dayFor(extra.id), "ai", "Asked for family-friendly"); ins.push(extra.title); } }
      reply(ins.length ? `Done. I've ${out.length ? "swapped the adults-only experiences for" : "added"} ${ins.join(", ")}, which families love.` : "Your trip's already family friendly.", ins.length ? { type: "update", title: "Made it family friendly", lines: ins } : undefined);
      return;
    }

    // 4. Named experiences: add or remove ("add a tea ceremony", "remove the sumo").
    const named = NAMED.find(([re]) => re.test(t));
    if (named) {
      const id = named[1]; const p = byId(id); const inTrip = tr.slots.find((s) => s.productId === id);
      if (removing) {
        if (!inTrip) { reply(`${p.title} isn't in your trip, so there's nothing to remove.`); return; }
        remove(inTrip.key);
        reply(`Done. I've removed ${p.title}, so day ${inTrip.day} is a little freer.`, { type: "update", title: `Removed: ${p.title}`, lines: [`Day ${inTrip.day}`] });
        return;
      }
      if (inTrip) { reply(`${p.title} is already in your trip, on day ${inTrip.day}.`); return; }
      if (b.children && ADULTS_ONLY.has(id)) { reply(`${p.title} is better suited to adults, so I'd suggest something else for the family. Your advisor can arrange it for the grown-ups on a separate evening if you'd like.`); return; }
      if (p.months && !p.months.includes(MONTHS.indexOf(b.month))) { reply(`${p.title} is only available ${p.months.includes(0) ? "in winter (December to March)" : "in summer (June to September)"}, and your trip is in ${b.month}. Tell me if you'd like to change the month, for example “go in January instead”.`); return; }
      // An experience somewhere not on the route adds that place first, so check that with the participant.
      const addIt = () => {
      let addedPlace = "";
      if (p.city && !legs(ref.current.brief.nights, ref.current.brief.places, ref.current.brief.boost).some((x) => x.city === p.city)) { const nb = { ...ref.current.brief, places: [...ref.current.brief.places, p.city] }; rebuild(nb); addedPlace = placeLabel(p.city); note(`Added ${addedPlace} to the route`, "ai", text.trim()); }
      const r2 = legs(ref.current.brief.nights, ref.current.brief.places, ref.current.brief.boost); const leg = r2.find((x) => x.city === p.city) ?? r2[0];
      const day = Math.min(leg.first + 1, leg.first + Math.max(0, leg.nights - 1)) || leg.first;
      add(id, day, "ai", `Asked for: “${text.trim()}”`);
      reply(`${addedPlace ? `I've added ${addedPlace} to your route (${routeNames(ref.current.brief)}), and ` : "I've added "}${addedPlace ? "" : ""}${p.title} on day ${day} in ${placeLabel(p.city as City)}. ${p.reason}.`, { type: "update", title: `Added: ${p.title}`, lines: [...(addedPlace ? [`New route: ${routeNames(ref.current.brief)}`] : []), `Day ${day} · ${p.duration ?? ""} · $${p.price.toLocaleString("en-AU")}pp`] });;
      };
      if (p.city && !route.some((x) => x.city === p.city)) { confirmFirst(`${p.title} is in ${placeLabel(p.city)}, which isn't on your route yet. Shall I add ${placeLabel(p.city)} to your trip? Your ${b.nights} nights would be shared across ${routeNames({ ...b, places: [...b.places, p.city] })}.`, `Added ${p.title}`, addIt); return; }
      addIt()
      return;
    }

    // 4a. A rest day ("a rest day in Kyoto", "can we have a free day?"): clear one experience and say which day.
    if (/\b(rest|free|down ?time|lazy|quiet|easy|spare|day off)\s*days?\b|\bday (off|to (rest|relax|recover))\b|\b(nothing planned|a break)\b/.test(t) && !removing) {
      const inCity = (["Tokyo", ...PLACE_WORDS.map(([, c]) => c)] as City[]).find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t) || (c === "Hiroshima" && /miyajima/.test(t)) || (c === "Hokkaido" && /niseko|sapporo/.test(t)));
      if (inCity && !route.some((x) => x.city === inCity)) { reply(`${placeLabel(inCity)} isn't on your route (${routeNames(b)}), so I can't add a rest day there. Your trip hasn't changed.`); return; }
      const exps = tr.slots.filter((sl) => ["tour", "experience"].includes(byId(sl.productId).kind) && (!inCity || byId(sl.productId).city === inCity));
      const byDay = new Map<number, typeof exps>(); exps.forEach((sl) => byDay.set(sl.day, [...(byDay.get(sl.day) ?? []), sl]));
      // Clear the day with the fewest plans, so only one thing comes out; later days first, so the trip ends gently.
      const day = [...byDay.keys()].sort((a, c) => byDay.get(a)!.length - byDay.get(c)!.length || c - a)[0];
      if (day === undefined) { reply(`${inCity ? `Your time in ${placeLabel(inCity)}` : "Your trip"} already has free days with nothing planned. You can leave them open, or ask me to add something.`); return; }
      const out = byDay.get(day)!;
      out.forEach((sl) => remove(sl.key));
      const where = placeLabel(byId(out[0].productId).city as City);
      reply(`Done. Day ${day} in ${where} is now a free day. I took out ${out.map((sl) => byId(sl.productId).title).join(" and ")}. Tap Undo if you'd like it back.`, { type: "update", title: `Free day: day ${day} in ${where}`, lines: out.map((sl) => `Removed ${byId(sl.productId).title}`) });
      return;
    }

    // 4c. Swapping one place for another ("swap Hiroshima for Osaka", "Osaka instead of Hiroshima").
    if (/\b(swap|switch|replace|change|instead( of)?|rather than|trade)\b/.test(t)) {
      const hits = PLACE_WORDS.filter(([re]) => re.test(t)).map(([, c]) => c);
      const allHits = ([[/\btokyo\b/, "Tokyo"], ...PLACE_WORDS] as [RegExp, City][]).map(([re, c]) => ({ c, at: t.search(re) })).filter((x) => x.at >= 0).sort((a, c) => a.at - c.at).map((x) => x.c);
      // "X instead of Y" / "X rather than Y" drops the second place; "swap Y for X" / "replace Y with X" drops the first.
      const dropFirst = !/\b(instead of|rather than)\b/.test(t);
      const onRoute = (c: City) => route.some((x) => x.city === c);
      let out = hits.find(onRoute); let inn = hits.find((c) => !onRoute(c));
      if (allHits.length === 2 && onRoute(allHits[0]) && onRoute(allHits[1])) { out = dropFirst ? allHits[0] : allHits[1]; inn = undefined;
        const keep = dropFirst ? allHits[1] : allHits[0];
        if (out === "Tokyo") { reply("Every trip in this draft starts in Tokyo, so I can't take it out. I can give it fewer nights, for example “a day less in Tokyo”."); return; }
        const nb = { ...b, places: b.places.filter((x) => x !== out) };
        confirmFirst(`${placeLabel(keep)} is already on your route. Shall I take ${placeLabel(out!)} out, and give its nights to the rest of the trip? Your ${nb.nights} nights would be ${routeNames(nb)}.`, `Removed ${placeLabel(out!)}`, () => {
          rebuild(nb); note(`Removed ${placeLabel(out!)} from the route`, "ai", text.trim());
          reply(`Done. I've taken ${placeLabel(out!)} out of your route. Your ${nb.nights} nights are now ${routeNames(nb)}.`, { type: "update", title: `Removed ${placeLabel(out!)}`, lines: [`New route: ${routeNames(nb)}`] });
        });
        return;
      }
      if (out && inn) {
        const nb = { ...b, places: [...b.places.filter((x) => x !== out), inn], ...(inn === "Hokkaido" && /\bski|snowboard/.test(t) ? { ski: true } : {}) };
        confirmFirst(`Shall I swap ${placeLabel(out)} for ${placeLabel(inn)}? Your ${nb.nights} nights would be ${routeNames(nb)}.`, `Swapped ${placeLabel(out)} for ${placeLabel(inn)}`, () => {
          rebuild(nb); note(`Swapped ${placeLabel(out)} for ${placeLabel(inn)} on the route`, "ai", text.trim());
          reply(`Done. I've swapped ${placeLabel(out)} for ${placeLabel(inn)}, with hotels, transfers and experiences there. Your ${nb.nights} nights are now ${routeNames(nb)}.`, { type: "update", title: `Swapped ${placeLabel(out)} for ${placeLabel(inn)}`, lines: [`New route: ${routeNames(nb)}`] });
        });
        return;
      }
    }

    // 4d. More (or fewer) nights in one place ("2 more nights in Kyoto", "longer in Tokyo", "a day less in Hakone").
    {
      const cityHit = ([[/\btokyo\b/, "Tokyo"], ...PLACE_WORDS.filter(([, c]) => c !== "Hokkaido" || !/\bski/.test(t))] as [RegExp, City][]).find(([re]) => re.test(t))?.[1];
      const more = t.match(/\b(a|an|one|two|three|four|five|couple( of)?|few|\d+)?\s*(more|extra|another|additional)?\s*(nights?|days?)\s+(more\s+|extra\s+|longer\s+)?(in|at)\b|\b(longer|more time|extra time|stay longer)\s+(in|at)\b/);
      const less = t.match(/\b(a|an|one|two|three|couple|\d+)?\s*(nights?|days?)\s+(less|fewer|shorter)\s+(in|at)\b|\b(less time|shorter|fewer (nights?|days?))\s+(in|at)\b/);
      if (cityHit && (more || less) && !(less && more && less.index! > more.index!)) {
        if (!route.some((x) => x.city === cityHit)) {
          if (less) { reply(`${placeLabel(cityHit)} isn't on your route (${routeNames(b)}). Your trip hasn't changed.`); return; }
        } else {
          const raw = (less ?? more)!; const word = (raw[1] ?? "").replace(/ of$/, "");
          const n = Math.max(1, numOf(word === "couple" ? "couple" : word || "1"));
          const cur = route.find((x) => x.city === cityHit)!.nights;
          const delta = less ? -Math.min(n, cur - 1) : n;
          if (!delta) { reply(`${placeLabel(cityHit)} is down to one night already, so I can't make it shorter. You could take it out instead, for example “skip ${placeLabel(cityHit)}”.`); return; }
          const boost = { ...(b.boost ?? {}) }; boost[cityHit] = (boost[cityHit] ?? 0) + delta;
          const nb = { ...b, nights: Math.max(3, Math.min(30, b.nights + delta)), boost };
          const nights = (x: number) => `${Math.abs(x)} night${Math.abs(x) === 1 ? "" : "s"}`;
          confirmFirst(`Shall I ${delta > 0 ? `add ${nights(delta)} in` : `take ${nights(delta)} off`} ${placeLabel(cityHit)}? Your trip would be ${nb.nights} nights: ${routeNames(nb)}. The rest of your route stays the same.`, `${delta > 0 ? "Added" : "Removed"} ${nights(delta)} in ${placeLabel(cityHit)}`, () => {
            whoAllowed.current = false; rebuild(nb); note(`${delta > 0 ? "Added" : "Removed"} ${nights(delta)} in ${placeLabel(cityHit)}`, "ai", text.trim());
            reply(`Done. ${placeLabel(cityHit)} now has ${legs(nb.nights, nb.places, nb.boost).find((x) => x.city === cityHit)!.nights} nights, and your trip is ${nb.nights} nights: ${routeNames(nb)}.`, { type: "update", title: `${placeLabel(cityHit)}: ${nights(delta)} ${delta > 0 ? "more" : "less"}`, lines: [`New route: ${routeNames(nb)}`] });
          });
          return;
        }
      }
    }

    // 4b. Adding or removing a place on the route ("add a few days in Osaka", "skip Hakone", "can we go skiing?").
    const placeIntent = /\b(add|include|go|going|visit|see|spend|stop|head|travel|trip to|time in|days? in|nights? in|skip|remove|drop|cut|instead of|without|leave out|ski|skiing|snowboard\w*|beach(es)?)\b/.test(t);
    const placeHit = placeIntent ? PLACE_WORDS.find(([re]) => re.test(t)) : undefined;
    if (placeHit) {
      const c = placeHit[1]; const onRoute = route.some((x) => x.city === c);
      if (removing && !onRoute) { reply(`${placeLabel(c)} isn't on your route (${routeNames(b)}), so there's nothing to take out. Your trip hasn't changed.`); return; }
      if (removing && onRoute) {
        if (c === "Tokyo") { reply("Every trip in this draft starts in Tokyo, so I can't take it out. I can make your time there shorter if you make another place longer."); return; }
        const nb = { ...b, places: b.places.filter((x) => x !== c) };
        confirmFirst(`Shall I take ${placeLabel(c)} out of your route? Your ${nb.nights} nights would be ${routeNames(nb)}.`, `Removed ${placeLabel(c)}`, () => {
          rebuild(nb); note(`Removed ${placeLabel(c)} from the route`, "ai", text.trim());
          reply(`Done. I've taken ${placeLabel(c)} out of your route. Your ${nb.nights} nights are now ${routeNames(nb)}.`, { type: "update", title: `Removed ${placeLabel(c)}`, lines: [`New route: ${routeNames(nb)}`] });
        });
        return;
      }
      if (!removing && !onRoute) {
        const nb = { ...b, places: [...b.places, c], ...(c === "Hokkaido" && /\bski|snowboard/.test(t) ? { ski: true } : {}) };
        confirmFirst(`Shall I add ${placeLabel(c)} to your route? Your ${nb.nights} nights would be shared across ${routeNames(nb)}.`, `Added ${placeLabel(c)}`, () => {
        rebuild(nb); note(`Added ${placeLabel(c)} to the route`, "ai", text.trim());
        const winterNote = c === "Hokkaido" && /\bski/.test(t) && ![11, 0, 1, 2].includes(MONTHS.indexOf(nb.month)) ? ` Skiing in Hokkaido runs from December to March, so tell me if you'd like to change the month, for example “go in January instead”.` : "";
        const short = legs(nb.nights, nb.places, nb.boost).filter((x) => x.nights < 2).map((x) => placeLabel(x.city));
        const shortNote = short.length ? ` ${short.join(" and ")} only ${short.length > 1 ? "get" : "gets"} one night now, so you might like to make the trip longer, for example “make it ${nb.nights + 3} nights”.` : "";
        reply(`Done. I've added ${placeLabel(c)} to your route. Your ${nb.nights} nights are now ${routeNames(nb)}, and I've added hotels, transfers and experiences there.${winterNote}${shortNote}`, { type: "update", title: `Added ${placeLabel(c)}`, lines: [`New route: ${routeNames(nb)}`] });
        });
        return;
      }
      if (!removing && onRoute && !/\b(nights?|days?|weeks?)\b/.test(t)) { reply(`${placeLabel(c)} is already on your route (${routeNames(b)}). To spend longer there, tell me how many nights you'd like the whole trip to be, for example “make it 14 nights”.`); return; }
    }

    // 5. Changes to the brief: length, month, who's coming, where you fly from, budget.
    //    The itinerary is rebuilt, keeping the participant's own choices.
    const r = read(text);
    const fac = (l: string) => r.facets.find((f) => f.label === l);
    const nb: Brief = { ...b };
    const what: string[] = [];
    const wholeTrip = /\b(make it|make the trip|change (it|the trip|the dates)|extend|shorten|instead|in total|altogether|whole trip|the trip (to|be))\b/.test(t) || t.trim().split(/\s+/).length <= 4;
    const addDays = t.match(/\b(add|extra|another|longer by)\s+(a|an|one|two|three|four|five|couple|few|\d+)?\s*(more\s+)?(of\s+)?(nights?|days?)\b/);
    const cutDays = t.match(/\b(remove|cut|drop|lose|shorter by)\s+(a|an|one|two|three|\d+)?\s*(nights?|days?)\b|\bshorter\b|\bone less\b/);
    if (fac("Length") && wholeTrip) { nb.nights = r.brief.nights; what.push(`${nb.nights} nights`); }
    else if (addDays) { nb.nights = Math.min(30, b.nights + Math.max(1, numOf(addDays[2] ?? "1"))); what.push(`${nb.nights} nights`); }
    else if (cutDays) { nb.nights = Math.max(3, b.nights - Math.max(1, numOf(cutDays[2] ?? "1"))); what.push(`${nb.nights} nights`); }
    const fullMonth = r.facets.some((f) => f.label === "When") && (new RegExp(`\\b${r.brief.month.toLowerCase()}\\b`).test(t) || /\b(spring|autumn|fall|winter|summer|cherry blossom)\b/.test(t)) && (r.brief.month !== "May" || /\b(in|to|during)\s+may\b/.test(t));
    if (fullMonth && r.brief.month !== b.month) { nb.month = r.brief.month; what.push(`in ${nb.month}`); }
    const joining = /\b(too|also|as well|join\w*|coming|bringing|plus)\b/.test(t);
    const relative = t.match(/\b(mum|mom|mother|dad|father|parents|sister|brother|grandma|grandmother|grandpa|grandfather|nan|nana|aunt|uncle|cousin|friend|friends|partner|wife|husband)\b/);
    const moreKids = t.match(/\b(a|an|one|two|three|\d+)?\s*(more\s+)?(kids?|children|child|sons?|daughters?|teens?|baby)\b/);
    // Who's travelling only changes when the message says someone is joining or dropping out, or gives a number.
    // Just mentioning someone ("stairs for my dad") doesn't change it.
    const leaving = /\b(can'?t|cannot|won'?t|isn'?t|aren'?t|not|no longer)\s+(be\s+)?(come|coming|make it|join\w*|travel\w*)\b|\bdropp(ed|ing) out\b|\bpulled out\b/.test(t);
    let whoChange = false;
    if (joining && !leaving && relative) { const n = relative[1] === "parents" ? 2 : relative[1] === "friends" ? 2 : 1; nb.adults = Math.min(20, b.adults + n); whoChange = true; }
    else if (joining && !leaving && moreKids) { nb.children = Math.min(10, b.children + Math.max(1, numOf(moreKids[1] ?? "1"))); whoChange = true; }
    else if (leaving && relative) { const n = relative[1] === "parents" ? 2 : relative[1] === "friends" ? 2 : 1; nb.adults = Math.max(1, b.adults - n); whoChange = nb.adults !== b.adults; }
    else if (/\b(just|only)\s+(me|myself)\b|\bsolo\b/.test(t)) { nb.adults = 1; nb.children = 0; whoChange = true; }
    else if (/\b(just|only)?\s*the (two|2) of us\b|\bjust us( two)?\b/.test(t)) { nb.adults = 2; nb.children = 0; whoChange = true; }
    else { const who = fac("Who"); if (who && who.value !== "Friends" && SAYS_HOW_MANY.test(t)) { nb.adults = r.brief.adults; nb.children = r.brief.children; whoChange = true; } }
    const alreadyWho = whoChange && nb.adults === b.adults && nb.children === b.children;
    if (whoChange && !alreadyWho) what.push(travellersLabel(nb).toLowerCase()); else whoChange = false;
    if (alreadyWho && !what.length) { reply(`Your trip's already planned for ${travellersLabel(b).toLowerCase()}, so nothing needs to change.`); return; }
    if (fac("From")) { nb.from = r.brief.from; what.push(`flying from ${nb.from}`); }
    if (fac("Budget")) { nb.budget = r.brief.budget; what.push(`about $${(nb.budget ?? 0).toLocaleString("en-AU")} pp`); }
    if (what.length) {
      const big = whoChange || nb.nights !== b.nights || nb.month !== b.month;
      const apply = () => {
      if (whoChange) whoAllowed.current = true;
      const before = pp();
      const next = keepChoices(buildTrip(nb), nb);
      ref.current.brief = nb; ref.current.trip = next; setBrief(nb); setTrip(next);
      note(`Updated the trip: ${what.join(", ")}`, "ai", text.trim());
      reply(`Done. Your trip is now ${nb.nights} nights in ${nb.month} for ${travellersLabel(nb).toLowerCase()}${nb.ownFlights ? "" : `, flying from ${nb.from}`}. I've rebuilt the days around it, keeping the hotels, flights and experiences you chose.`, { type: "update", title: "Trip updated", lines: [`${nb.nights} nights · ${nb.month} · ${travellersLabel(nb)}`, `Now about $${pp().toLocaleString("en-AU")} pp (was $${before.toLocaleString("en-AU")})`] });
      };
      if (big) {
        const changes = [whoChange && travellersLabel(nb).toLowerCase(), nb.nights !== b.nights && `${nb.nights} nights (was ${b.nights})`, nb.month !== b.month && `${nb.month} (was ${b.month})`].filter(Boolean).join(", ");
        confirmFirst(`Just to check: shall I change your trip to ${changes}? I'll rebuild the days and keep the hotels, flights and experiences you chose.`, `Updated the trip: ${what.join(", ")}`, apply);
        return;
      }
      apply();
      return;
    }

    // 6. Price questions.
    if (/\b(how much|cost|costs|price|prices|total)\b/.test(t) && !/\b(cheaper|less|lower|reduce|save)\b/.test(t)) {
      const tt = totals(tr, b);
      reply(`For ${travellersLabel(b).toLowerCase()}, it's about $${tt.total.toLocaleString("en-AU")} in total ($${tt.pp.toLocaleString("en-AU")} per person), including flights, stays and experiences. You'd earn around ${tt.points.toLocaleString("en-AU")} points. Prices are a guide. Your advisor confirms live pricing before anything is booked.`);
      return;
    }

    // 7. Cheaper or more luxurious: swap hotels (and, for cheaper, flights) within each group.
    const cheaper = /\b(cheaper|less expensive|lower (the )?(cost|price)|save( some)? money|budget|afford\w*|too (expensive|much|pricey)|reduce|spend less)\b/.test(t);
    const fancier = /\b(luxur\w*|splurge|fancier|nicer|best (hotels?|rooms?)|treat|more expensive|upgrade (the )?(hotels?|rooms?|stays?))\b/.test(t);
    if (cheaper || fancier) {
      const before = pp();
      const swapped: string[] = [];
      for (const sl of tr.slots) {
        const cur = byId(sl.productId);
        if (cur.kind !== "stay" && !(cheaper && cur.kind === "flight")) continue;
        const pool = PRODUCTS.filter((p) => p.group === cur.group);
        const pick = pool.reduce((a, c) => ((cheaper ? c.price < a.price : c.price > a.price) ? c : a), cur);
        if (pick.id !== cur.id) { swap(sl.key, pick.id, cheaper ? "Asked to make it cheaper" : "Asked for more luxury", "ai"); swapped.push(pick.title); }
      }
      if (!swapped.length) reply(cheaper ? "Your trip's already using the best-value hotels and flights in this draft. To bring it down further, you could make it shorter, remove an experience, or ask your advisor about other options." : "Your trip already has the most luxurious hotels in this draft. Your advisor can look at suites and extras when she checks your trip.");
      else reply(`Done. I've moved you to ${swapped.join(", ")}.`, { type: "update", title: cheaper ? "Made it better value" : "Upgraded your stays", lines: [`Now about $${pp().toLocaleString("en-AU")} pp (was $${before.toLocaleString("en-AU")})`] });
      return;
    }

    // 8. Pace, only claiming a change when there is one.
    if (/\b(relax\w*|slow\w*|less busy|fewer (things|activities)|more (free|down) ?time|rest)\b/.test(t)) {
      if (b.pace === "Relaxed") { reply("Your trip's already at a relaxed pace, with one plan on most days. If you'd like it lighter still, tell me what to drop, or tap Remove on anything you can skip."); return; }
      setPace("Relaxed", "ai");
      reply("Done. I've slowed things down so most days have one plan with free time around it. Your flights and stays haven't changed.", { type: "update", title: "Pace set to relaxed", lines: ["Fewer experiences, more free afternoons", "Flights and stays kept"] });
      return;
    }
    if (/\b(more (to do|things|activities)|fuller|busier|packed|see everything)\b/.test(t)) {
      if (b.pace === "Full") { reply("Your trip's already at a full pace. Tell me what you'd like to add, for example “a sumo morning” or “a cooking class”, and I'll fit it in."); return; }
      setPace("Full", "ai");
      reply("I've added more to each day, mostly morning tours, so your evenings stay free.", { type: "update", title: "Pace set to full", lines: ["Extra guided tours in Tokyo and Kyoto"] });
      return;
    }

    // 9. Flights.
    if (/\bfirst class\b|\bfly first\b|\bupgrade (the |our |my )?flights?\b/.test(t)) {
      const s = slotOf("flight-out");
      if (!s) { reply("You're booking your own flights, so there aren't any in this trip to upgrade. Your advisor can help with points upgrades."); return; }
      if (s.productId === "f-nh-out") { reply("Your flight to Japan is already ANA First, the most private seat to Japan."); return; }
      swap(s.key, "f-nh-out", "Wanted to upgrade to First", "ai");
      reply("I've upgraded your flight to Japan to ANA First. The First Square suite is the most private seat to Japan. Your flight home stays in Business.", { type: "update", title: "Flight to Japan: ANA First", lines: ["+$6,960pp", "Your advisor can check points upgrades too"] });
      return;
    }

    // 10. A more traditional stay.
    if (/\b(ryokans?|traditional)\b/.test(t)) {
      const s = slotOf("stay-Kyoto");
      if (!s) { const h = slotOf("stay-Hakone") ?? slotOf("stay-Hiroshima"); if (h && !["s-gora", "s-iwaso"].includes(h.productId)) { const to = byId(h.productId).city === "Hakone" ? "s-gora" : "s-iwaso"; swap(h.key, to, "Wanted a more traditional stay", "ai"); reply(`I've moved you to ${byId(to).title}, a traditional ryokan.`, { type: "update", title: `Stay: ${byId(to).title}`, lines: [byId(to).reason] }); } else reply("Your trip already includes a traditional ryokan stay. Kyoto has the most famous ones. Say “add Kyoto” and I'll include Tawaraya."); return; }
      if (s?.productId === "s-tawaraya") { reply("You're already staying at Tawaraya, Kyoto's most traditional ryokan. For Hakone, Gora Kadan is a former imperial retreat with a private onsen."); return; }
      const was = s ? byId(s.productId).title : "your Kyoto hotel";
      if (s) swap(s.key, "s-tawaraya", "Wanted a more traditional stay", "ai");
      reply("I've moved your Kyoto stay to Tawaraya, Kyoto's most traditional ryokan. It's 300 years old with only 18 rooms, so your advisor will confirm availability.", { type: "update", title: "Kyoto stay: Tawaraya Ryokan", lines: [`Replaces ${was}`, "Kaiseki breakfast and dinner included"] });
      return;
    }

    // 11. "More food", "more culture"...
    const love = LOVES.find(([re]) => re.test(t));
    if (love && /\b(more|add|love|into|like|want|keen)\b/.test(t)) {
      const city = route.map((l) => l.city).find((c) => rankExperiences(c, { ...b, interests: [love[1]] }).some((p) => (p.interests ?? []).includes(love[1]) && !has(p.id)));
      const p = city && rankExperiences(city, { ...b, interests: [love[1]] }).find((x) => (x.interests ?? []).includes(love[1]) && !has(x.id));
      if (!p) { reply(`Your trip already has the best ${love[1].toLowerCase()} experiences in this draft. Your advisor knows plenty more.`); return; }
      const day = dayFor(p.id);
      add(p.id, day, "ai", `Asked for more ${love[1].toLowerCase()}`);
      reply(`I've added ${p.title} on day ${day} in ${p.city}. ${p.reason}.`, { type: "update", title: `Added: ${p.title}`, lines: [`Day ${day} · ${p.duration ?? ""}`] });
      return;
    }

    // 12. A person.
    if (/\b(advisor|human|person|specialist|talk|speak|call me|phone)\b/.test(t)) {
      reply(ref.current.advisorKnown ? `${ADVISOR.first} can join you here and see everything we've planned so far.` : "A Japan specialist can join you here and see everything we've planned so far.", { type: "handoff" });
      return;
    }

    // 13. Anything else: note it for the advisor rather than a dead end.
    note(`Asked for: “${text.trim()}”`, "you");
    reply(`I've added a note for ${adv()}: “${text.trim()}”. ${ref.current.advisorKnown ? "She'll" : "They'll"} take it into account when ${ref.current.advisorKnown ? "she checks" : "they check"} your trip. Your trip hasn't changed. I can change hotels, flights, the pace, dates or who's coming, or add and remove experiences.`, { type: "handoff" });
  }

  // Live advisor: invite → connecting → the advisor joins with the whole trip in view.
  function inviteAdvisor() {
    meetAdvisor();
    if (hours === "out") { setOverlay(null); setHandoffMode("book"); setScreen("handoff"); return; }
    setOverlay({ type: "advisor" });
    if (live !== "off") return;
    setLive("connecting");
    setConnectStep(0);
    later(900, () => setConnectStep(1));
    later(2100, () => setConnectStep(2));
    later(2900, () => { setConnectStep(3); joinLive(); });
  }
  function cancelInvite() { clearTimers(); setLive("off"); setOverlay(null); }

  function advisorSays(msgs: Msg[], delay = 1500) {
    later(Math.min(400, delay / 3), () => setAdvisorTyping(true));
    later(delay, () => { setAdvisorTyping(false); setLiveMsgs((x) => [...x, ...msgs]); });
  }

  function joinLive() {
    const { trip: tr, brief: b, changes: ch } = ref.current;
    setLive("live");
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setLiveMsgs([m("system", `${ADVISOR.first} joined · ${time}`), m("system", undefined, { type: "trip" })]);
    const swapNote = [...ch].reverse().find((c) => c.text.startsWith("Swapped") && c.by === "you");
    const opener = !tr.slots.length
      ? `Hi Jane, I'm ${ADVISOR.first}. I've planned Japan trips for ${ADVISOR.years} years. I can see the brief you're shaping, so let's finish it together. Ask me anything along the way.`
      : swapNote
      ? `Hi Jane, I'm ${ADVISOR.first}. I've planned Japan trips for ${ADVISOR.years} years, and I've got your trip open. I can see you ${swapNote.text.charAt(0).toLowerCase() + swapNote.text.slice(1)}${swapNote.reason ? ` (“${swapNote.reason.toLowerCase()}”)` : ""}. Good call.`
      : `Hi Jane, I'm ${ADVISOR.first}. I've planned Japan trips for ${ADVISOR.years} years, and I've got your ${b.nights}-night trip open. It's a lovely shape: ${tripTitle(b)}${b.places.some((c) => c === "Hokkaido" || c === "Okinawa") ? ", with bullet trains and a short domestic flight" : " by rail, so there are no long drives"}.`;
    advisorSays([m("advisor", opener)], 1300);
    const route = legs(b.nights, b.places, b.boost);
    const kyotoLeg = route.find((x) => x.city === "Kyoto") ?? route[route.length - 1];
    const idea = (kyotoLeg.city === "Kyoto" ? ["x-kikunoi", "x-tea", "x-moss"] : rankExperiences(kyotoLeg.city, b).map((p) => p.id)).find((id) => !tr.slots.some((s) => s.productId === id)) ?? "x-nara";
    const why = b.occasion
      ? `For your ${b.occasion.toLowerCase()}, I'd add this on your last night in ${kyotoLeg.city}. I know the team, and I can make it special.`
      : `One idea from my own trips: I'd add this in ${kyotoLeg.city}. It's the highlight my clients mention most.`;
    if (!tr.slots.length) return;
    later(3400, () => advisorSays([m("advisor", why), m("advisor", undefined, { type: "suggest", productId: idea, day: kyotoLeg.first + kyotoLeg.nights - 1, state: "open" })], 1900));
  }

  function answerSuggestion(id: number, accept: boolean) {
    const msg = ref.current.liveMsgs.find((x) => x.id === id);
    if (!msg || msg.card?.type !== "suggest") return;
    const card = msg.card;
    setLiveMsgs((x) => x.map((y) => (y.id === id ? { ...y, card: { ...card, state: accept ? "accepted" : "declined" } } : y)));
    if (accept) {
      addTracked(card.productId, card.day, "advisor", `${ADVISOR.first}'s suggestion, accepted by you`);
      advisorSays([m("advisor", `Lovely. It's on day ${card.day}, and I'll ask about a table once we confirm dates. When you're happy, send the trip to me. I'll check live availability and send you a quote. There's nothing to pay until you're sure.`), m("advisor", undefined, { type: "handoff" })], 1700);
    } else {
      advisorSays([m("advisor", "No problem at all. Your trip's already in great shape. When you're ready, send it to me and I'll check availability and send you a quote."), m("advisor", undefined, { type: "handoff" })], 1500);
    }
  }

  function messageAdvisor(text: string) {
    log("Message to advisor", text);
    setLiveMsgs((x) => [...x, m("user", text)]);
    const t = text.toLowerCase();
    const { trip: tr, brief: b } = ref.current;
    let reply = "Noted. I've added that to your trip notes so nothing gets lost. Is there anything else you'd like me to look at?";
    if (/price|cost|budget|\$/.test(t)) reply = `Your trip comes to about $${totals(tr, b).pp.toLocaleString("en-AU")} per person right now. I can often do better on stays through our preferred partners, and I'll show you the options in my quote.`;
    else if (/busy|crowd|when|date|april|season/.test(t)) reply = `${b.month} is popular, so the sooner we hold rooms, the better. I'll check Gora Kadan first because it books out quickly.`;
    else if (/call|phone|video|meet/.test(t)) reply = `Of course. I have time tomorrow at 10am or 2pm. Tap “Send to ${ADVISOR.first}”, choose a phone or video call, and I'll send you an invite.`;
    else if (/send|finalise|book|quote/.test(t) && !tr.slots.length) reply = "Happy to. Let's finish your brief and build a draft first, then you can send the whole trip to me in one go.";
    else if (/send|finalise|book|quote/.test(t)) { advisorSays([m("advisor", "Perfect. Tap below and I'll take it from here."), m("advisor", undefined, { type: "handoff" })]); return; }
    advisorSays([m("advisor", reply)], 1700 + Math.random() * 900);
  }

  function sendToAdvisor(method: string, when: string) {
    log("Sent to specialist", `${method} · ${when}`);
    setSentWith({ method, when });
    setOverlay(null);
    setScreen("sent");
  }
  /* ---------- Save & share (prototype auth) ---------- */
  function saveTrip() {
    if (!signedIn) { setOverlay({ type: "auth", intent: "save" }); return; }
    setSaved(true);
    showToast("Saved to My Trips. Pick it up on any device.");
  }
  function shareTrip() {
    if (!signedIn) { setOverlay({ type: "auth", intent: "share" }); return; }
    setSaved(true);
    setOverlay({ type: "share" });
  }
  function completeSignUp(intent: "save" | "share") {
    setSignedIn(true);
    setSaved(true);
    if (intent === "share") setOverlay({ type: "share" });
    else { setOverlay(null); showToast("Account created and trip saved to My Trips."); }
  }
  function invite(email: string, role: "view" | "edit") {
    setShared((x) => [...x.filter((y) => y.email !== email), { email, role }]);
    note(`Shared the trip with ${email} (${role === "edit" ? "can edit" : "can view"})`, "you");
  }
  function setAccount(v: boolean) { setSignedIn(v); if (!v) { setSaved(false); setShared([]); } }

  function openHandoff() { meetAdvisor(); setHandoffFrom(screen === "handoff" || screen === "sent" ? "trip" : screen); setOverlay(null); setHandoffMode(hours === "out" ? "book" : "send"); setScreen("handoff"); }

  // Prototype nav: jump to any screen with sensible state.
  function jump(to: string) {
    clearTimers();
    setOverlay(null);
    setSearching(false);
    setAdvisorTyping(false);
    setAiTyping(false);
    const sample = read(SAMPLE);
    const ensureTrip = () => {
      seed("built");
      return ref.current.trip;
    };
    const resetLive = () => { setLive("off"); setLiveMsgs([]); setConnectStep(0); };
    switch (to) {
      // In the tasks, "home" (e.g. "Back to Travel Associates") is the Japan page, so participants never reach the homepage.
      case "home": clearSearch(); resetLive(); setPage(TASK ? "japan" : "home"); setScreen("home"); break;
      case "japan": clearSearch(); resetLive(); setPage("japan"); setScreen("home"); break;
      case "search": clearSearch(); setScreen("search"); break;
      case "searching": search(SAMPLE); break;
      case "results": setQuery(SAMPLE); setReading(sample); setScreen("search"); break;
      case "results-plain": setQuery("Japan"); setReading(read("Japan")); setScreen("search"); break;
      case "handover": setReading(sample); setQuery(SAMPLE); setPlanFor(null); setPMsgs([]); startPlanningFrom(sample); break;
      case "planner": seed("confirm"); setScreen("planner"); break;
      case "planner-all": { const r = read("Japan"); setReading(r); setQuery("Japan"); setPMsgs([]); startPlanningFrom(r); break; }
      case "planner-stays": seed("stays"); setScreen("planner"); break;
      case "planner-budget": seed("budget"); setScreen("planner"); break;
      case "review": seed("review"); setScreen("planner"); break;
      case "building": { const b = seed("review"); setScreen("planner"); answer("review", b); break; }
      case "ready": seed("built"); setScreen("planner"); break;
      case "trip": ensureTrip(); setScreen("trip"); break;
      case "swap": { const t = ensureTrip(); setScreen("trip"); setOverlay({ type: "swap", slot: t.slots.find((s) => byId(s.productId).group === "stay-Kyoto")!.key }); break; }
      case "ask": ensureTrip(); setScreen("trip"); setAskMsgs([]); setOverlay({ type: "ask" }); break;
      case "connecting": ensureTrip(); setScreen("trip"); resetLive(); setLive("connecting"); setConnectStep(1); setOverlay({ type: "advisor" }); break;
      case "live": ensureTrip(); setScreen("trip"); resetLive(); setOverlay({ type: "advisor" }); joinLive(); break;
      case "handoff": ensureTrip(); setHandoffMode("send"); setScreen("handoff"); break;
      case "book": ensureTrip(); setHandoffMode("book"); setScreen("handoff"); break;
      case "save-out": ensureTrip(); setAccount(false); setScreen("trip"); setOverlay({ type: "auth", intent: "save" }); break;
      case "search-hotels": { const t = ensureTrip(); setScreen("trip"); setOverlay({ type: "swap", slot: t.slots.find((x) => byId(x.productId).group === "stay-Kyoto")!.key }); break; }
      case "share": ensureTrip(); setSignedIn(true); setSaved(true); setScreen("trip"); setOverlay({ type: "share" }); break;
      case "sent": ensureTrip(); setSentWith({ method: "Live chat", when: "As soon as possible" }); setScreen("sent"); break;
    }
  }

  // What the itinerary's own buttons call: each one can be undone.
  const swapTracked = (key: string, productId: string, reason?: string) => { const cur = ref.current.trip.slots.find((x) => x.key === key); track(`Swapped ${cur ? byId(cur.productId).title : "an item"} for ${byId(productId).title}`, () => swap(key, productId, reason)); };
  const removeTracked = (key: string) => { const cur = ref.current.trip.slots.find((x) => x.key === key); track(`Removed ${cur ? byId(cur.productId).title : "an item"}`, () => remove(key)); };
  const addTracked = (productId: string, day: number, by: Change["by"] = "you", reason?: string) => { track(`Added ${byId(productId).title}`, () => add(productId, day, by, reason)); };
  const setPaceTracked = (pace: Pace) => { track(`Changed the pace to ${pace.toLowerCase()}`, () => setPace(pace)); };
  const lastChange = undoStack[undoStack.length - 1] ?? null;

  const suggestionsFor = (day: number) => {
    const city = legs(brief.nights, brief.places, brief.boost).slice().reverse().find((l) => day >= l.first)!.city;
    return rankExperiences(city, brief).filter((p) => !trip.slots.some((s) => s.productId === p.id));
  };

  /* ---------- Unmoderated tasks 2.1–2.4 (research.ts) ---------- */
  const [ready, setReady] = useState(!SUBTASK);
  const [taskDone, setTaskDone] = useState(false);
  /** Goes up each time a participant tries to carry on after the task is done, to flash the message again. */
  const [doneNudge, setDoneNudge] = useState(0);
  const nudgeDone = () => { setDoneNudge((n) => n + 1); log("Tried to continue after task complete"); };
  /** Itinerary changes made in this task, counted for 2.3. */
  const [count, setCount] = useState(0);
  const markOnSave = useRef(false);

  const snapNow = (): Snap => ({
    query, reading, planFor, brief, pMsgs, answered, current, planPhase, trip, changes,
    choices: { groups: [...choices.current.groups], added: choices.current.added, removed: [...choices.current.removed] },
    askMsgs, signedIn, saved, shared, advisorKnown, count,
  });

  function apply(x: Snap) {
    // Saved halfway through building: ask the last question again rather than waiting for a build that won't finish.
    const building = x.planPhase === "building";
    setQuery(x.query); setReading(x.reading); setPlanFor(x.planFor);
    setConversation(x.pMsgs, new Set(building ? x.answered.filter((q) => q !== "review") : x.answered), building ? "review" : x.current, x.brief, building ? "asking" : x.planPhase);
    ref.current.trip = x.trip; setTrip(x.trip);
    ref.current.changes = x.changes; setChanges(x.changes);
    choices.current = { groups: new Map(x.choices.groups), added: x.choices.added, removed: new Set(x.choices.removed) };
    stack.current = []; setUndoStack([]);
    setAskMsgs(x.askMsgs); setSignedIn(x.signedIn); setSaved(x.saved); setShared(x.shared);
    ref.current.advisorKnown = x.advisorKnown; setAdvisorKnown(x.advisorKnown);
    msgSeq = Math.max(msgSeq, ...x.pMsgs.map((y) => y.id), ...x.askMsgs.map((y) => y.id), ...x.changes.map((y) => y.id));
  }

  /** Tasks 2.2–2.4 need a draft itinerary. If the last task didn't get that far, fill in the gaps. */
  function fillGaps(x: Snap | null): string {
    if (x && x.trip.slots.length) { apply(x); return "carried on from the last task"; }
    if (x && x.pMsgs.length) {
      // Partway through the planner: keep their answers, use typical choices for the rest, and build the draft.
      const b = x.brief;
      apply({ ...x, trip: buildTrip(b), planPhase: "ready", current: null, answered: ORDER.filter((q) => applies(q, b)) });
      setPMsgs((y) => [...y,
        pm("ai", "I've filled in the rest of your brief with popular choices, so you can see a draft. You can change any of it."),
        pm("ai", `Your ${b.nights}-night draft is ready: ${tripTitle(b)}. Every part can be changed, here or in the itinerary.`, { kind: "ready" })]);
      return "planner wasn't finished: filled in the rest";
    }
    seed("built");
    return "nothing saved from the last task: used the sample trip";
  }

  useEffect(() => {
    if (!SUBTASK) return;
    const e = enter(SUBTASK);
    let detail: string = e.how;
    if (e.how === "resume") { apply(e.snap); setCount(e.snap.count); detail = "reopened in the same tab"; }
    else if (SUBTASK !== "2.1") {
      const x = e.how === "carried" || e.how === "restart" ? e.snap : null;
      detail = (e.how === "restart" ? "went back to the start · " : "") + fillGaps(x);
      // The state this task starts with, for "Go back to the start". A restart already has it.
      if (!(e.how === "restart" && x)) markOnSave.current = true;
    }
    if (SUBTASK === "2.2") setScreen("planner");
    if (SUBTASK === "2.3" || SUBTASK === "2.4") setScreen("trip");
    setReady(true);
    log("Task opened", detail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save after every change, since Optimal can close the tab at any moment.
  useEffect(() => {
    if (!SUBTASK || !ready) return;
    const x = snapNow();
    if (markOnSave.current) { markOnSave.current = false; markStart(SUBTASK, { ...x, count: 0 }); }
    save(SUBTASK, x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, query, reading, planFor, brief, pMsgs, answered, current, planPhase, trip, changes, askMsgs, signedIn, saved, shared, advisorKnown, count]);

  // Count itinerary changes: each one that can be undone is one change.
  const prevStack = useRef(0);
  useEffect(() => {
    if (ready && undoStack.length > prevStack.current) setCount((c) => c + 1);
    prevStack.current = undoStack.length;
  }, [ready, undoStack.length]);

  // When the task is done: 2.1 once the draft is ready, 2.3 after enough changes, 2.4 once the trip is sent to
  // the advisor (after a moment, so the confirmation can be read first). After that the phone stops responding.
  useEffect(() => {
    if (!ready || taskDone) return;
    const finish = (detail: string) => {
      setTaskDone(true);
      (document.activeElement as HTMLElement | null)?.blur?.();
      log("Task complete", detail);
    };
    if (SUBTASK === "2.1" && planPhase === "ready" && trip.slots.length > 0) finish(STRIP.map((x) => `${x.label}: ${x.value(brief)}`).join(" · "));
    else if (SUBTASK === "2.3" && CHANGES_TO_COMPLETE_2_3 > 0 && count >= CHANGES_TO_COMPLETE_2_3) finish(`${count} changes`);
    else if (SUBTASK === "2.4" && screen === "sent") {
      const t = window.setTimeout(() => finish(`Sent to ${ADVISOR.first}: ${sentWith.method} · ${sentWith.when}`), 2500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, planPhase, trip, count, screen]);

  // Which screen they're on, for the sheet.
  useEffect(() => {
    if (!SUBTASK || !ready) return;
    const name = overlay ? `${screen} › ${overlay.type}` : screen;
    setScreenName(name);
    log("Opened", name);
  }, [ready, screen, overlay?.type]);

  return {
    ready, taskDone, doneNudge, nudgeDone,
    screen, setScreen, page, plannerFrom, planFromJapanPage, query, searching, reading, search, clearSearch, closeSearch, brief, setBrief, startPlanning,
    pMsgs, current, answered, pTyping, planPhase, planFor, answer, editAnswer, planText, changeBasics,
    trip, changes, swap: swapTracked, remove: removeTracked, add: addTracked, setPace: setPaceTracked, undo, lastChange, answerConfirm, advisorKnown, overlay, setOverlay, hours, setHours, live, connectStep, liveMsgs,
    advisorTyping, inviteAdvisor, cancelInvite, answerSuggestion, messageAdvisor, askMsgs, aiTyping, ask, fresh,
    signedIn, setAccount, saved, shared, saveTrip, shareTrip, completeSignUp, invite,
    toast, notInPrototype, handoffMode, setHandoffMode, handoffFrom, openHandoff, sendToAdvisor, sentWith, jump, suggestionsFor,
  };
}

export type Store = ReturnType<typeof useStore>;
const Ctx = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useStore()}>{children}</Ctx.Provider>;
}
export const useShape = () => useContext(Ctx)!;
