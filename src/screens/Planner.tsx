import { useEffect, useRef, useState, type ReactNode } from "react";
import { ADVISOR, BUDGET_MAX, BUDGET_MIN, overBudget, unplannedRequests, MONTHS as ALL_MONTHS, PLACES, placeLabel, type City, INTERESTS, MAX_ADULTS, MAX_CHILDREN, NIGHTS_MAX, NIGHTS_MIN, ORIGINS, legs, money, totals, travellersLabel, tripTitle, byId, type Brief, type Cabin, type Interest, type Pace } from "../data";
import { STRIP, budgetTier, type Q } from "../conversation";
import { useShape, type PMsg } from "../store";
import { InviteButton, Steps } from "../components/Shared";
import { Check, Chevron, Mic, Send, Spark } from "../components/Icons";

/* ---------- Hand-off from search into the planner ---------- */

export function Handover() {
  const s = useShape();
  const facets = s.reading?.facets ?? [];
  const raw = s.reading?.brief.raw ?? s.query;
  return (
    <div className="handover" role="status" aria-live="polite">
      <img className="handover__bg" src="assets/video/japan-fuji-poster.jpg" alt="" />
      <div className="handover__body">
        <p className="handover__brand"><Spark />Travel Associates trip planner</p>
        <p className="h3">Taking your idea to the <em>trip planner</em></p>
        {raw && <p className="handover__quote">“{raw}”</p>}
        <div className="handover__facets">
          {facets.map((f, i) => (
            <span key={f.label} className="facet handover__facet" style={{ animationDelay: `${300 + i * 220}ms` }}><small>{f.label}</small>{f.value}</span>
          ))}
        </div>
        <div className="handover__bar"><span /></div>
        <p className="handover__note">Your search is saved, so you can go back to it anytime.</p>
      </div>
    </div>
  );
}

/* ---------- Planner ---------- */

const HINTS: Partial<Record<Q, string>> = {
  // Kept short enough to fit on one line beside the mic button.
  when: "Or type “two weeks in late April”",
  who: "Or type “my wife and two teens”",
  flights: "Or type “business from Sydney”",
  stays: "Or type “ryokans with onsens”",
  interests: "Or type what you love doing",
  budget: "Or type “around $20k each”",
  musts: "Or type anything else to know",
};

export function PlannerScreen() {
  const s = useShape();
  const [text, setText] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const answered = new Set(s.answered);
  const filled = STRIP.filter((x) => answered.has(x.q)).length;

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [s.pMsgs.length, s.pTyping]);
  useEffect(() => {
    const el = stripRef.current?.querySelector(".is-current");
    el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [s.current]);

  const lastQ = [...s.pMsgs].reverse().find((m) => m.q)?.id;
  const lastReady = [...s.pMsgs].reverse().find((m) => m.kind === "ready")?.id;
  const send = () => { s.planText(text); setText(""); };
  const placeholder = s.planPhase === "ready" ? "Ask to change anything" : (s.current && HINTS[s.current]) || "Type anything, or tap an answer";

  return (
    <div className="layer layer-enter tp">
      <header className="tp-head">
        {s.plannerFrom === "japan"
          ? <button className="tp-back" onClick={() => s.setScreen("home")} aria-label="Back to the Japan page"><Chevron />Japan</button>
          : <button className="tp-back" onClick={() => s.setScreen("search")} aria-label="Back to search results"><Chevron />Search</button>}
        <div className="tp-head__title"><b><Spark />Trip planner</b><span>{s.brief.destination} · {s.planPhase === "ready" ? "draft ready" : "shaping your brief"}</span></div>
        <InviteButton />
      </header>

      <div className="tp-strip-wrap">
        <div className="tp-strip" ref={stripRef} aria-label="Your trip so far">
          {STRIP.map((x) => {
            const done = answered.has(x.q);
            const cur = s.current === x.q;
            return (
              <button key={x.q} className={`tp-slot${done ? " is-done" : ""}${cur ? " is-current" : ""}`} disabled={!done || s.planPhase === "building"} onClick={() => s.editAnswer(x.q)}
                aria-label={done ? `${x.label}: ${x.value(s.brief)}. Change` : `${x.label}: not answered yet`}>
                <small>{x.label}</small>
                <span>{done ? x.value(s.brief) : cur ? "Answering…" : "—"}</span>
              </button>
            );
          })}
        </div>
        <div className="tp-progress" aria-hidden="true"><span style={{ width: `${s.planPhase === "ready" ? 100 : (filled / STRIP.length) * 100}%` }} /></div>
      </div>

      <div className="tp-log" ref={logRef} aria-live="polite">
        {s.pMsgs.map((m) => <Turn key={m.id} m={m} active={m.q !== undefined && m.q === s.current && m.id === lastQ} latestReady={m.id === lastReady} />)}
        {s.pTyping && <div className="msg msg--ai msg--typing tp-typing"><span /><span /><span /></div>}
      </div>

      <form className="tp-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div className="followup__bar">
          <span className="ai-mark"><Spark /></span>
          <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Tell the trip planner anything"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          {!text && <button type="button" className="mic-btn" aria-label="Speak instead" onClick={s.notInPrototype}><Mic /></button>}
          <button type="submit" className="followup__send" aria-label="Send" disabled={!text.trim()}><Send /></button>
        </div>
      </form>
    </div>
  );
}

function Turn({ m, active, latestReady }: { m: PMsg; active: boolean; latestReady: boolean }) {
  if (m.who === "user") return <p className="msg msg--user tp-user fade-up">{m.text}</p>;
  return (
    <div className="tp-ai fade-up">
      {m.text && <p className="tp-ai__text">{m.text}</p>}
      {active && m.q && <Widget q={m.q} />}
      {m.kind === "build" && <BuildWidget />}
      {m.kind === "ready" && (latestReady ? <ReadyWidget /> : <p className="w w--replaced fade-up caption">This draft has been replaced by the updated one below.</p>)}
    </div>
  );
}

/* ---------- Adaptive answer UI ---------- */

function W({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  return <div className="w fade-up">{children}{foot && <div className="w__foot">{foot}</div>}</div>;
}

function Choice({ title, sub, onClick, pressed, img, aside }: { title: string; sub?: string; onClick: () => void; pressed?: boolean; img?: string; aside?: ReactNode }) {
  return (
    <button className="w-choice" aria-pressed={pressed} onClick={onClick}>
      {img && <img src={img} alt="" />}
      <span className="w-choice__text"><b>{title}</b>{sub && <span>{sub}</span>}</span>
      {aside}
      {pressed && <span className="w-tick"><Check /></span>}
    </button>
  );
}

function Counter({ label, sub, value, min, max, onChange }: { label: string; sub?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper">
      <div className="stack-v"><span className="label-m">{label}</span>{sub && <span className="caption">{sub}</span>}</div>
      <div className="stepper__ctrl">
        <button className="round" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>−</button>
        <b aria-live="polite">{value}</b>
        <button className="round" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>+</button>
      </div>
    </div>
  );
}

function Widget({ q }: { q: Q }) {
  const s = useShape();
  const b = s.brief;
  const go = (patch: Partial<Brief> = {}) => s.answer(q, patch);
  switch (q) {
    case "confirm": return <ConfirmW />;
    case "when": return <WhenW b={b} go={go} />;
    case "where": return <WhereW b={b} go={go} />;
    case "who": return <WhoW b={b} go={go} />;
    case "ages": return <AgesW b={b} go={go} />;
    case "surprise": return (
      <div className="w-pair fade-up">
        <Choice title="Yes, it's a surprise" sub="Your advisor will contact you discreetly" onClick={() => go({ surprise: true })} />
        <Choice title="No, we're planning together" onClick={() => go({ surprise: false })} />
      </div>
    );
    case "flights": return <FlightsW b={b} go={go} />;
    case "stays": return <StaysW b={b} go={go} />;
    case "bath": return (
      <div className="w-pair fade-up">
        <Choice title="Yes, please" sub="Usually about $300 more a night" img="assets/unsplash/stay-ryokan.jpg" onClick={() => go({ bath: true })} />
        <Choice title="Not needed" sub="Shared onsens are beautiful too" onClick={() => go({ bath: false })} />
      </div>
    );
    case "interests": return <InterestsW b={b} go={go} />;
    case "pace": return (
      <div className="w-stack fade-up">
        {([["Relaxed", "One plan a day, long lunches, free afternoons", 1], ["Balanced", "A morning and an evening plan, with downtime", 2], ["Full", "Make the most of every day", 3]] as [Pace, string, number][]).map(([p, sub, n]) => (
          <Choice key={p} title={p} sub={sub} pressed={b.pace === p} onClick={() => go({ pace: p })} aside={<span className="w-dots" aria-hidden="true">{[1, 2, 3].map((d) => <i key={d} className={d <= n ? "on" : ""} />)}</span>} />
        ))}
      </div>
    );
    case "budget": return <BudgetW b={b} go={go} />;
    case "musts": return <MustsW b={b} go={go} />;
    case "review": return <ReviewW />;
  }
}

function ConfirmW() {
  const s = useShape();
  const facets = s.reading?.facets ?? [{ label: "Where", value: s.brief.destination }];
  return (
    <W foot={<><button className="btn" onClick={() => s.answer("confirm")}>That's right</button><button className="btn btn--outline" onClick={() => s.changeBasics()}>Change something</button></>}>
      <dl className="w-facts">
        {facets.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
      </dl>
      {s.brief.raw && <p className="caption">From your search: “{s.brief.raw}”</p>}
    </W>
  );
}

const MONTH_HINTS = ["Snow", "Snow", "Blossom", "Blossom", "Green", "Rainy", "Festivals", "Summer", "Quiet", "Autumn", "Maple", "Lights"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function WhenW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [month, setMonth] = useState(b.month);
  const [nights, setNights] = useState(b.nights);
  const [flexible, setFlexible] = useState(b.flexible);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" }); }, []);
  const l = legs(nights, b.places);
  return (
    <W foot={<button className="btn" onClick={() => go({ month, nights, flexible })}>Continue</button>}>
      <div className="w-months" ref={ref}>
        {MONTHS.map((m, i) => (
          <button key={m} className="w-month" aria-pressed={month === m} onClick={() => setMonth(m)}>
            <b>{m.slice(0, 3)}</b><span>{MONTH_HINTS[i]}</span>
          </button>
        ))}
      </div>
      <div className="w-range">
        <div className="w-range__head"><span className="w-big">{nights} <small>nights</small></span><span className="caption">{l.map((x) => `${x.city} ${x.nights}`).join(" · ")}</span></div>
        <input type="range" min={NIGHTS_MIN} max={NIGHTS_MAX} value={nights} onChange={(e) => setNights(+e.target.value)} aria-label="Number of nights" />
      </div>
      <label className="w-switch">
        <span><b>My dates are flexible</b><span className="caption">Up to 3 days either side, for better rooms</span></span>
        <input type="checkbox" checked={flexible} onChange={(e) => setFlexible(e.target.checked)} />
        <i aria-hidden="true" />
      </label>
    </W>
  );
}

const OCCASIONS = ["Anniversary", "Honeymoon", "Birthday", "Retirement"];

function WhoW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [adults, setAdults] = useState(b.adults);
  const [children, setChildren] = useState(b.children);
  const [occasion, setOccasion] = useState(b.occasion);
  return (
    <W foot={<button className="btn" onClick={() => go({ adults, children, occasion, childAges: b.childAges.slice(0, children) })}>Continue</button>}>
      <div>
        <Counter label="Adults" value={adults} min={1} max={MAX_ADULTS} onChange={setAdults} />
        <Counter label="Children" sub="Under 18" value={children} min={0} max={MAX_CHILDREN} onChange={setChildren} />
      </div>
      {children > 0 && <p className="w-note fade-up"><Spark />I'll ask their ages next, so I can find the right rooms.</p>}
      <div className="stack-v gap-8">
        <p className="caption">Celebrating something?</p>
        <div className="chip-wrap">
          {OCCASIONS.map((o) => <button key={o} className="chip" aria-pressed={occasion === o} onClick={() => setOccasion(occasion === o ? null : o)}>{o}</button>)}
        </div>
      </div>
    </W>
  );
}

function AgesW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [ages, setAges] = useState<string[]>(Array.from({ length: b.children }, (_, i) => b.childAges[i] ?? ""));
  return (
    <W foot={<button className="btn" disabled={ages.some((a) => !a)} onClick={() => go({ childAges: ages })}>Continue</button>}>
      {ages.map((a, i) => (
        <div key={i} className="stack-v gap-8">
          <p className="label-m">Child {i + 1}</p>
          <div className="chip-wrap">
            {["Under 5", "5–11", "12–17"].map((g) => <button key={g} className="chip" aria-pressed={a === g} onClick={() => setAges(ages.map((x, j) => (j === i ? g : x)))}>{g}</button>)}
          </div>
        </div>
      ))}
    </W>
  );
}

const CABINS: [Cabin, string, string][] = [
  ["Premium economy", "More room, priority boarding", "from $2,200 pp"],
  ["Business", "Lie-flat bed, lounge access", "from $9,780 pp"],
  ["First", "Private suite, chauffeur transfers", "from $23,700 pp"],
];

function FlightsW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [from, setFrom] = useState(b.from);
  const [cabin, setCabin] = useState<Cabin>(b.cabin);
  return (
    <W foot={<><button className="btn" onClick={() => go({ from, cabin, ownFlights: false })}>Continue</button><button className="link" onClick={() => go({ ownFlights: true })}>I'll book my own flights</button></>}>
      <div className="stack-v gap-8">
        <p className="caption">Flying from</p>
        <div className="chip-wrap">{ORIGINS.map((o) => <button key={o} className="chip" aria-pressed={from === o} onClick={() => setFrom(o)}>{o}</button>)}</div>
      </div>
      <div className="w-stack">
        {CABINS.map(([c, sub, price]) => (
          <Choice key={c} title={c} sub={sub} pressed={cabin === c} onClick={() => setCabin(c)} aside={<span className="w-price">{price}<small>return</small></span>} />
        ))}
      </div>
    </W>
  );
}

/** "Where in Japan?": Tokyo is always the first stop; the rest are optional. */
function WhereW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [pick, setPick] = useState<City[]>(b.places);
  const toggle = (c: City) => setPick(pick.includes(c) ? pick.filter((x) => x !== c) : [...pick, c]);
  const l = legs(b.nights, pick);
  const winter = [11, 0, 1, 2].includes(ALL_MONTHS.indexOf(b.month));
  const dropped = pick.length + 1 > l.length;
  return (
    <W foot={<button className="btn" onClick={() => go({ places: pick })}>Continue</button>}>
      <p className="caption">Starting in Tokyo · {l.map((x) => `${placeLabel(x.city)} ${x.nights}`).join(" · ")} nights</p>
      <div className="w-tiles w-tiles--2">
        {PLACES.map((p) => (
          <button key={p.city} className="w-tile" aria-pressed={pick.includes(p.city)} onClick={() => toggle(p.city)}>
            <img src={p.img} alt="" /><b>{p.label}</b><span>{p.city === "Hokkaido" ? (winter ? "Powder snow and ski days" : "Lavender, lakes and seafood") : p.blurb}</span>
            {pick.includes(p.city) && <span className="w-tick"><Check /></span>}
          </button>
        ))}
      </div>
      {dropped && <p className="w-note fade-up"><Spark />That's more places than nights, so I'll keep the first ones. Add nights to fit them all in.</p>}
      {!dropped && l.some((x) => x.nights < 2) && (() => {
        const short = l.filter((x) => x.nights < 2).map((x) => placeLabel(x.city));
        const who = short.length === l.length ? "Every place" : short.length === 1 ? short[0] : `${short.slice(0, -1).join(", ")} and ${short[short.length - 1]}`;
        return <p className="w-note fade-up"><Spark />{who} would only get one night. I'd suggest at least two nights per place, so add nights or choose fewer places.</p>;
      })()}
    </W>
  );
}

const STAY_STYLES: [string, string, string][] = [
  ["Grand hotels", "Aman, The Peninsula", "assets/unsplash/stay-tokyo.jpg"],
  ["Ryokans & onsens", "Tatami, kaiseki, hot springs", "assets/unsplash/stay-ryokan.jpg"],
  ["Design-led", "New and architectural", "assets/unsplash/dest-seoul.jpg"],
  ["Hidden retreats", "Secluded gardens and calm", "assets/unsplash/package-garden.jpg"],
];

function StaysW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [pick, setPick] = useState<string[]>(b.stayStyle);
  const toggle = (x: string) => setPick(pick.includes(x) ? pick.filter((y) => y !== x) : [...pick, x]);
  return (
    <W foot={<button className="btn" onClick={() => go({ stayStyle: pick })}>{pick.length ? "Continue" : "Surprise me"}</button>}>
      <div className="w-tiles w-tiles--2">
        {STAY_STYLES.map(([t, sub, img]) => (
          <button key={t} className="w-tile" aria-pressed={pick.includes(t)} onClick={() => toggle(t)}>
            <img src={img} alt="" /><b>{t}</b><span>{sub}</span>
            {pick.includes(t) && <span className="w-tick"><Check /></span>}
          </button>
        ))}
      </div>
    </W>
  );
}

const INTEREST_IMG: Record<Interest, string> = {
  Food: "assets/shape/sushi.png", Design: "assets/articles/luxury-tokyo.jpg", Culture: "assets/articles/tea-ceremony.jpg",
  Nature: "assets/shape/kyoto-guide.png", Onsen: "assets/unsplash/stay-ryokan.jpg", Art: "assets/articles/cultural-gems.jpg", Shopping: "assets/articles/other-golden-route.jpg",
};

function InterestsW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [pick, setPick] = useState<Interest[]>(b.interests);
  const toggle = (x: Interest) => setPick(pick.includes(x) ? pick.filter((y) => y !== x) : [...pick, x]);
  return (
    <W foot={<><button className="btn" onClick={() => go({ interests: pick })}>{pick.length ? `Continue with ${pick.length}` : "A bit of everything"}</button></>}>
      <div className="w-tiles w-tiles--3">
        {INTERESTS.map((i) => (
          <button key={i} className="w-tile w-tile--sm" aria-pressed={pick.includes(i)} onClick={() => toggle(i)}>
            <img src={INTEREST_IMG[i]} alt="" /><b>{i}</b>
            {pick.includes(i) && <span className="w-tick"><Check /></span>}
          </button>
        ))}
      </div>
    </W>
  );
}

function BudgetW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [v, setV] = useState(b.budget ?? 18000);
  const tier = budgetTier(v);
  const people = b.adults + b.children;
  return (
    <W foot={<><button className="btn" onClick={() => go({ budget: v })}>Continue</button><button className="link" onClick={() => go({ budget: null })}>Not sure, guide me</button></>}>
      <div className="w-range">
        <div className="w-range__head"><span className="w-big">{money(v)}{v >= BUDGET_MAX ? "+" : ""} <small>pp</small></span><span className="caption">≈ {money(v * people)}{v >= BUDGET_MAX ? "+" : ""} for {people}</span></div>
        <input type="range" min={BUDGET_MIN} max={BUDGET_MAX} step={1000} value={Math.max(BUDGET_MIN, Math.min(v, BUDGET_MAX))} onChange={(e) => setV(+e.target.value)} aria-label="Budget per person" />
        <div className="w-range__ends caption"><span>$8k</span><span>$200k+</span></div>
      </div>
      <p key={tier.label} className="w-note fade-up"><Spark /><span><b>{tier.label}.</b> {tier.note}</span></p>
    </W>
  );
}

const MUSTS = ["Private guides", "Michelin dining", "Step-free access", "Adults-only stays", "Late check-outs"];
const NOS = ["Long road transfers", "Early flights", "Big group tours", "Shared transfers"];

function MustsW({ b, go }: { b: Brief; go: (p: Partial<Brief>) => void }) {
  const [musts, setMusts] = useState(b.musts);
  const on = (t: "must" | "no", l: string) => musts.some(([a, x]) => a === t && x === l);
  const toggle = (t: "must" | "no", l: string) => setMusts(on(t, l) ? musts.filter(([a, x]) => !(a === t && x === l)) : [...musts, [t, l]]);
  return (
    <W foot={<button className="btn" onClick={() => go({ musts })}>{musts.length ? "Continue" : "Nothing else"}</button>}>
      <div className="stack-v gap-8">
        <p className="caption">Must-haves</p>
        <div className="chip-wrap">{MUSTS.map((l) => <button key={l} className="chip" aria-pressed={on("must", l)} onClick={() => toggle("must", l)}>✓ {l}</button>)}</div>
      </div>
      <div className="stack-v gap-8">
        <p className="caption">Deal-breakers</p>
        <div className="chip-wrap">{NOS.map((l) => <button key={l} className="chip" aria-pressed={on("no", l)} onClick={() => toggle("no", l)}>✕ {l}</button>)}</div>
      </div>
    </W>
  );
}

function ReviewW() {
  const s = useShape();
  const b = s.brief;
  const rows: [string, string, Q][] = [
    ["When", `${b.month} 2027 · ${b.nights} nights${b.flexible ? " · flexible" : ""}`, "when"],
    ["Places", ["Tokyo", ...b.places.map(placeLabel)].join(", "), "where"],
    ["Who", `${travellersLabel(b)}${b.occasion ? ` · ${b.occasion}` : ""}${b.surprise ? " · surprise" : ""}`, "who"],
    ["Flights", b.ownFlights ? "Booking my own" : `${b.cabin} from ${b.from}`, "flights"],
    ["Stays", `${b.stayStyle.join(", ") || "A mix"}${b.bath ? " · private onsen" : ""}`, "stays"],
    ["Loves", b.interests.join(", ") || "A bit of everything", "interests"],
    ["Pace", b.pace, "pace"],
    ["Budget", b.budget ? `About ${money(b.budget)} pp` : "Guide me", "budget"],
    ["Musts", b.musts.map(([t, l]) => `${t === "must" ? "✓" : "✕"} ${l}`).join(", ") || "None", "musts"],
  ];
  return (
    <W foot={<button className="btn btn--ai btn--block btn--lg" onClick={() => s.answer("review")}><Spark />{s.trip.slots.length ? "Update my itinerary" : "Build my itinerary"}</button>}>
      <div className="w-review">
        <img src="assets/video/japan-fuji-poster.jpg" alt="" />
        <div><p className="caption">Your brief</p><p className="h4">{b.destination}{b.occasion ? <>, <em>{b.occasion.toLowerCase()}</em></> : ""}</p></div>
      </div>
      <dl className="w-facts w-facts--edit">
        {rows.map(([k, v, q]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd><button className="link" onClick={() => s.editAnswer(q)} aria-label={`Change ${k.toLowerCase()}`}>Change</button></div>
        ))}
      </dl>
    </W>
  );
}

function BuildWidget() {
  const s = useShape();
  const b = s.brief;
  const [step, setStep] = useState(0);
  const done = s.planPhase === "ready";
  const items: [string, string][] = [
    [b.start === "signature" ? "Starting from TA's Signature route" : "Choosing your route", tripTitle(b)],
    [b.ownFlights ? "Planning around your own flights" : `Finding ${b.cabin.toLowerCase()} flights from ${b.from}`, b.ownFlights ? "Arriving into Tokyo" : "Qantas, Japan Airlines and ANA"],
    ["Matching hotels and ryokans", b.stayStyle.length ? b.stayStyle.join(", ") : "TA's Tier 1 and 2 stays"],
    ["Adding tours and experiences", b.occasion ? `Including something for your ${b.occasion.toLowerCase()}` : "Private guides first"],
    ["Working out the points you'd earn", "Using the same rules as our advisors"],
  ];
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setStep((x) => Math.min(x + 1, items.length - 1)), 950);
    return () => clearInterval(t);
  }, [done, items.length]);
  return <div className="w w--build fade-up"><Steps items={items} step={done ? items.length : step} /></div>;
}

function ReadyWidget() {
  const s = useShape();
  const b = s.brief;
  const t = totals(s.trip, b);
  const kinds = s.trip.slots.map((x) => byId(x.productId).kind);
  const n = (k: string[]) => kinds.filter((x) => k.includes(x)).length;
  return (
    <div className="w w--ready fade-up">
      <div className="w-ready__img">
        <img src="assets/video/japan-fuji-poster.jpg" alt="" />
        <span className="pill pill--ai"><Spark />Your draft</span>
      </div>
      <div className="stack-v gap-4">
        <p className="h4">{tripTitle(b)}</p>
        <p className="caption">{b.nights} nights · {b.month} 2027 · {travellersLabel(b)}</p>
      </div>
      <div className="w-counts">
        {!b.ownFlights && <span><b>{n(["flight"])}</b>flights</span>}
        <span><b>{n(["stay"])}</b>hotels</span>
        <span><b>{n(["tour", "experience"])}</b>tours & experiences</span>
      </div>
      <div className="w-ready__price">
        <span><span className="caption">Estimated </span><b>{money(t.pp)}</b><span className="caption"> pp</span></span>
        <span className="earn"><img src="assets/initial/earn-pts.svg" alt="" />{t.points.toLocaleString("en-AU")} pts</span>
      </div>
      {overBudget(s.trip, b) > 0 && <p className="w-note"><Spark /><span><b>About {money(overBudget(s.trip, b))} pp over your {money(b.budget!)} budget.</b> Open the itinerary and ask me to make it cheaper, or {s.advisorKnown ? ADVISOR.first : "your advisor"} can find other options.</span></p>}
      {unplannedRequests(s.trip, b).length > 0 && <p className="w-note"><Spark /><span><b>Noted for {s.advisorKnown ? ADVISOR.first : "your advisor"}:</b> {unplannedRequests(s.trip, b).join(", ")}.</span></p>}
      <div className="w__foot">
        <button className="btn" onClick={() => s.setScreen("trip")}>Open itinerary</button>
        <button className="btn btn--outline" onClick={s.saveTrip}>{s.saved ? "Saved" : "Save trip"}</button>
        <button className="link" onClick={s.inviteAdvisor}>{s.hours === "out" ? "Book an advisor" : s.advisorKnown ? `Review with ${ADVISOR.first}` : "Review with an advisor"}</button>
      </div>
    </div>
  );
}
