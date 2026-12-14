import { useRef } from "react";
import { useShape } from "../store";
import { VIEW_ONLY } from "../mode";
import { Spark } from "../components/Icons";

// The live site's call icon (Material "LocalPhoneOutlined").
const CallIcon = () => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.54 5c.06.89.21 1.76.45 2.59l-1.2 1.2c-.41-1.2-.67-2.47-.76-3.79zm9.86 12.02c.85.24 1.72.39 2.6.45v1.49c-1.32-.09-2.59-.35-3.8-.75zM7.5 3H4c-.55 0-1 .45-1 1 0 9.39 7.61 17 17 17 .55 0 1-.45 1-1v-3.49c0-.55-.45-1-1-1-1.24 0-2.45-.2-3.57-.57-.1-.04-.21-.05-.31-.05-.26 0-.51.1-.71.29l-2.2 2.2c-2.83-1.45-5.15-3.76-6.59-6.59l2.2-2.2c.28-.28.36-.67.25-1.02C8.7 6.45 8.5 5.25 8.5 4c0-.55-.45-1-1-1" /></svg>
);

// The mobile TA Japan destination page (travelassociates.com/destinations/asia-luxury-travel/japan).
// Task 1 starts here; in Task 2 (and the facilitator view) it is where closing search lands.
// The header, video banner (with a search box, like the homepage), trip planner FAB and sticky
// enquiry bar are live; the rest of the page is a capture of the live page, split into sections.
const PAGE_PARTS = [0, 1, 2, 3].map((i) => `assets/japan-page/page-${i}.jpg`);


export function JapanPage() {
  const s = useShape();
  const scrollRef = useRef<HTMLDivElement>(null);
  const open = () => s.setScreen("search");
  // The banner fills the screen, so ↓ scrolls by one screen (less the header).
  const down = () => { const el = scrollRef.current; el?.scrollTo({ top: el.clientHeight - 48, behavior: "smooth" }); };
  // Task 1: the page only scrolls. Nothing responds to taps and no messages are shown.
  const act = (fn: () => void) => (VIEW_ONLY ? () => {} : fn);
  return (
    // Task 1 (view only): the page scrolls; nothing on it responds to taps.
    <div className={`page page--japan${VIEW_ONLY ? " is-view-only" : ""}`} id="page">
      <header className="ta-header">
        <div className="ta-header__side ta-header__side--left">
          <button className="touch" onClick={act(s.notInPrototype)} aria-label="Menu"><img src="assets/hamburger-icon.svg" alt="" /></button>
          <button className="touch" onClick={act(open)} aria-label="Search"><img className="ico-search-ai" src="assets/search-ai.svg" alt="" /></button>
        </div>
        <span className="ta-header__logo" role="link" tabIndex={0} onClick={act(s.notInPrototype)} style={{ cursor: "pointer" }}><img src="assets/logo.svg" alt="Travel Associates" /></span>
        <div className="ta-header__side ta-header__side--right">
          <button className="touch" onClick={act(s.notInPrototype)} aria-label="Wishlist"><img src="assets/wishlist-icon.svg" alt="" /></button>
          <button className="touch" onClick={act(s.notInPrototype)} aria-label="My account">
            <span className="myacc" title="Signed in">
              <span className="w360">
                <span className="inner"><img src="assets/w360-inner-ring.svg" alt="" /></span>
                <span className="centre"><img src="assets/w360-centre-ring.svg" alt="" /></span>
                <span className="mark"><img src="assets/w360-mark.svg" alt="" /></span>
              </span>
              {s.signedIn ? <span className="avatar--initials">JD</span> : <span className="avatar"><img src="assets/person.svg" alt="" /></span>}
            </span>
          </button>
        </div>
      </header>

      <div className="jp-scroll" ref={scrollRef}>
        <section className="jp-hero">
          <video muted loop playsInline autoPlay poster="assets/video/japan-kyoto-banner-poster.jpg" src="assets/video/japan-kyoto-banner.mp4" />
          <div className="jp-hero__content">
            <h1 className="jp-hero__title">Japan</h1>
            {/* Styled like the search bar on the live TA homepage: frosted white, dark AI search icon. */}
            <button className="page__search jp-search" onClick={act(open)}>
              <img className="jp-search__icon" src="assets/search-ai-dark.svg" alt="" />
              Describe your dream holiday
            </button>
          </div>
          <button className="jp-hero__down" onClick={act(down)} aria-label="Scroll down">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.5" d="M12 5v14M6 13l6 6 6-6" /></svg>
          </button>
        </section>
        {/* Captured content: tapping it shows the "not part of today's prototype" message (nothing in Task 1). */}
        <div className="jp-rest" onClick={VIEW_ONLY ? undefined : s.notInPrototype}>
          {/* While search covers the page, only the top image is loaded: the rest are long and take a lot of memory. */}
          {PAGE_PARTS.filter((_, i) => i === 0 || s.screen === "home").map((src, i) => <img key={src} src={src} alt={i === 0 ? "Luxury Japan holidays" : ""} loading={i === 0 ? "eager" : "lazy"} />)}
        </div>
      </div>

      {/* Trip planner FAB: icon only, no motion, white with a subtle-grey outline. Skips search. */}
      <button className="jp-fab" onClick={act(s.planFromJapanPage)} aria-label="Trip planner"><Spark /></button>

      <div className="jp-sticky">
        <button className="jp-sticky__call" onClick={act(s.notInPrototype)}><CallIcon /><span>Call 1300 730 536</span></button>
        <button className="jp-sticky__enquire" onClick={act(s.notInPrototype)}>Enquire about Japan</button>
      </div>
    </div>
  );
}
