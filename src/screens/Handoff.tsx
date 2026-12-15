import { useState } from "react";
import { ADVISOR, totals, tripTitle } from "../data";
import { useShape } from "../store";
import { Head } from "../components/Shared";
import { Calendar, ChatIcon, Check, Clock, Phone, Spark, Store, Video } from "../components/Icons";

const SEND_WHEN = ["As soon as possible", "This evening", "Tomorrow"];
const BOOK_WHEN = ["Tomorrow 9:00am", "Tomorrow 11:30am", "Tomorrow 2:00pm", "Thu 10:00am"];

export function Handoff() {
  const s = useShape();
  const book = s.handoffMode === "book";
  const methods = [
    { key: book ? "Message" : "Live chat", sub: book ? `${ADVISOR.first} replies in chat` : "Carry on here", icon: <ChatIcon /> },
    { key: "Phone call", sub: "0412 345 678", icon: <Phone /> },
    { key: "Video call", sub: "Share screens", icon: <Video /> },
    { key: "In store", sub: ADVISOR.store, icon: <Store /> },
  ];
  const [method, setMethod] = useState(book ? "Phone call" : "Live chat");
  const [when, setWhen] = useState(book ? BOOK_WHEN[0] : SEND_WHEN[0]);
  const [notes, setNotes] = useState("");
  const t = totals(s.trip, s.brief);
  const products = s.trip.slots.length;

  return (
    <div className="layer layer-enter">
      <Head title={book ? "Book a time with a specialist" : "Send to a specialist"} sub="No payment needed" onBack={() => s.setScreen(s.handoffFrom)} />
      <div className="scroll">
        <div className="pad stack-v gap-20">
          <div className="stack-v gap-8">
            <p className="h3">{book ? <>Our specialists are <em>offline</em></> : <>Hand your trip to {ADVISOR.first}</>}</p>
            <p className="body-sm weak">
              {book
                ? `Live advisors are available 8am to 8pm AEST, 7 days. Book a time, and your trip will be waiting for ${ADVISOR.first}. She'll know it before you say hello.`
                : `${ADVISOR.first} will finalise your trip, check live availability, find the best way to book each part and send you a quote.`}
            </p>
          </div>

          <div className="adv-card">
            <img src={ADVISOR.photo} alt="" />
            <div>
              <p className="label-m">{ADVISOR.first} {ADVISOR.last}</p>
              <p className="caption">{ADVISOR.focus} · {ADVISOR.store}</p>
              <p className="caption">{ADVISOR.rating} ★ · {ADVISOR.years} years planning Japan</p>
            </div>
            {!book && <span className="pill" style={{ background: "#e9f5ee", color: "#135c32" }}><span className="online-dot" />Online</span>}
          </div>

          <section className="stack-v gap-4">
            <p className="planner__label">What {ADVISOR.first} will see</p>
            <ul className="share-list">
              <li><Check /><div><span className="label-m">Your trip</span><span className="caption">{tripTitle(s.brief)} · {s.brief.nights} nights · {products} products</span></div></li>
              <li><Check /><div><span className="label-m">Your choices and reasons</span><span className="caption">{s.changes.length ? `${s.changes.length} change${s.changes.length === 1 ? "" : "s"}, in your words` : "Your brief, must-haves and deal-breakers"}</span></div></li>
              <li><Check /><div><span className="label-m">Your conversations</span><span className="caption">With AI{s.live === "live" ? ` and ${ADVISOR.first}` : ""}, so nothing is repeated</span></div></li>
              <li><Check /><div><span className="label-m">Points you'd earn</span><span className="caption">About {t.points.toLocaleString("en-AU")} pts on an estimated ${t.total.toLocaleString("en-AU")}</span></div></li>
            </ul>
          </section>

          <section className="field">
            <p className="planner__label">How should {ADVISOR.first} reach you?</p>
            <div className="method">
              {methods.map((m) => (
                <button key={m.key} className="start" aria-pressed={method === m.key} onClick={() => setMethod(m.key)}>
                  {m.icon}<span><b>{m.key}</b><small>{m.sub}</small></span>
                </button>
              ))}
            </div>
          </section>

          <section className="field">
            <div className="field__head"><p className="planner__label">{book ? "Pick a time" : "When?"}</p>{book && <span className="caption"><Clock className="ico--sm" /> AEST</span>}</div>
            <div className="chip-wrap">
              {(book ? BOOK_WHEN : SEND_WHEN).map((w) => <button key={w} className="chip" aria-pressed={when === w} onClick={() => setWhen(w)}>{book && <Calendar className="ico--sm" />}{w}</button>)}
            </div>
          </section>

          <section className="field">
            <p className="planner__label">Anything else {ADVISOR.first} should know?</p>
            <textarea className="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="E.g. it's a surprise, so please don't call before 6pm" />
          </section>

          <section className="contact">
            <p className="caption">Your details</p>
            {s.signedIn ? (
              <>
                <p className="label-m">Jane Doe</p>
                <p className="caption">jane.doe@email.com · 0412 345 678</p>
              </>
            ) : (
              <div className="stack-v gap-8" style={{ marginTop: 6 }}>
                <input className="field-input" placeholder="Full name" aria-label="Full name" />
                <input className="field-input" type="email" placeholder="Email" aria-label="Email" />
                <input className="field-input" type="tel" placeholder="Mobile" aria-label="Mobile" />
              </div>
            )}
          </section>

          <p className="ai__disclaimer"><Spark />Prices and availability are a guide until {ADVISOR.first} confirms them. Nothing is booked and there's nothing to pay until you're ready.</p>
        </div>
      </div>
      <div className="foot">
        <button className="btn btn--block btn--lg" onClick={() => s.sendToAdvisor(method, when)}>
          {book ? `Book ${ADVISOR.first} for ${when}` : `Send to ${ADVISOR.first}`}
        </button>
      </div>
    </div>
  );
}

export function Sent() {
  const s = useShape();
  const book = s.handoffMode === "book";
  const { method, when } = s.sentWith;
  const reply = book
    ? `${ADVISOR.first} will ${method === "Phone call" ? "call you" : method === "Video call" ? "video call you" : method === "In store" ? "meet you in store" : "message you"} ${when.replace(/^(\w+) /, "$1 at ")}. Your trip is saved and waiting for her.`
    : method === "Live chat"
      ? `${ADVISOR.first} has your trip, your choices and your conversations. She'll reply here, usually within 15 minutes.`
      : `${ADVISOR.first} has your trip, your choices and your conversations. She'll be in touch by ${method.toLowerCase()} ${when === "As soon as possible" ? "soon" : when.toLowerCase()}.`;
  return (
    <div className="layer layer-enter">
      <div className="scroll">
        <div className="sent">
          <div className="sent__mark"><Check /></div>
          <div className="stack-v gap-8">
            <p className="h3">Your trip is with <em>{ADVISOR.first}</em></p>
            <p className="body-sm weak">{reply}</p>
          </div>
          <div className="ref"><span className="caption">Trip reference</span><b>TA-JP-48213</b></div>
          <ol className="timeline">
            <li className="is-done"><div><span className="label-m">Trip shared with {ADVISOR.first}</span><span className="caption">Just now · nothing to re-type</span></div></li>
            <li><div><span className="label-m">{ADVISOR.first} checks availability</span><span className="caption">And finds the best way to book each part for you</span></div></li>
            <li><div><span className="label-m">You get a proposal and quote</span><span className="caption">Usually within one business day</span></div></li>
            <li><div><span className="label-m">Book when you're ready</span><span className="caption">There's nothing to pay until then</span></div></li>
          </ol>
          <div className="card-msg">
            <p className="eyebrow"><Spark />What happens next</p>
            <p className="body-sm">{ADVISOR.first} will be in touch shortly to assist you with finalising and booking your trip.</p>
          </div>
          <div className="stack-v gap-12">
            <button className="btn btn--block btn--lg" onClick={() => s.setScreen("trip")}>View my trip</button>
            <button className="btn btn--outline btn--block" onClick={() => s.jump("home")}>Back to Travel Associates</button>
          </div>
        </div>
      </div>
    </div>
  );
}
