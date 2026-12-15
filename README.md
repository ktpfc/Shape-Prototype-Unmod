# Shape prototype · unmoderated trial (Optimal Workshop)

A copy of the [Shape prototype](https://github.com/ktpfc/Shape-Prototype) with Task 2 split into four tasks for
**Optimal Workshop**. Optimal opens each task from its own link and closes the tab when the task ends, so this copy
saves progress in the participant's browser after every action, and each task's link picks up where the last one
finished. The original prototype is unchanged.

Live at **https://ktpfc.github.io/Shape-Prototype-Unmod/**

## Task links

| Task | Link | Opens on | Ends with |
|---|---|---|---|
| 2.1 | `/task-2-1` | Search | "Task complete" once the draft itinerary is ready |
| 2.2 | `/task-2-2` | Trip planner, "Your draft" | No message (verbal feedback) |
| 2.3 | `/task-2-3` | Itinerary | "Task complete" after two changes to the itinerary |
| 2.4 | `/task-2-4` | Itinerary | "Task complete" a moment after the trip is sent to Nadine |

Add the link after `https://ktpfc.github.io/Shape-Prototype-Unmod`, for example
`https://ktpfc.github.io/Shape-Prototype-Unmod/task-2-1`.

- **Once a task is complete, the phone stops responding.** Scrolling still works, but taps and typing don't, and
  trying to carry on (for example "Open itinerary" at the end of 2.1) flashes the "Task complete" message.
- **On desktop the phone is centred and fits the window.** It's full size with the pretend iPhone bars when the window
  is tall enough. On shorter windows the bars are hidden first, then it's scaled down only as much as needed (to 90% at
  most), and then it gets shorter, so its bottom bar is always on screen.
- **Task 2.1 starts a new participant.** It clears anything saved before and gives them a new random ID (like `P-7KQ2ZD`).
  To name a test session, add `?pid=` to the 2.1 link, for example `/task-2-1?pid=TEST-01`. The later links don't need it.
- **Each later task carries on** from where the last one finished: the same brief, conversation, itinerary and changes.
- **Gaps are filled in.** If the participant didn't finish the planner, 2.2 uses popular choices for the rest and builds
  the draft. If nothing was saved at all (skipped ahead, or a different browser), it uses the sample trip.
- **Going back to the start of a task:** add `?restart` to a task link (for example `/task-2-3?restart`) to reset that task to how it
  opened. There's no link for this under the phone, so participants can't do it themselves.
- **Reloading the same tab** (or Safari reloading it to free memory) keeps their progress.
- **A change in 2.3** is anything that can be undone: a swap, an added or removed item, a pace change, or a change the AI
  makes. A change the AI asks about only counts once they tap "Yes please". To turn the 2.3 message off, set
  `CHANGES_TO_COMPLETE_2_3` to `0` in `src/research.ts`.

## Recording answers in a Google Sheet

Each action is sent to a Google Sheet as one row: time, participant ID, task, screen, what happened, the detail
(the search, each planner answer, each change, what they asked the AI, screens opened), and the participant's device,
browser, operating system and browser window size. Email addresses are replaced with
`[email]`, and the name, email and phone fields on the handoff form aren't recorded. Rows are sent even as Optimal closes
the tab.

Recording is off until the sheet is connected:

1. Create a Google Sheet.
2. **Extensions → Apps Script**. Replace the code with the contents of [`google-sheet/Code.gs`](google-sheet/Code.gs), and save.
3. **Deploy → New deployment**. Type: **Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, and allow access.
   To update the script later: paste the new code, save, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
   This keeps the same URL. (A "New deployment" would give a new URL that the prototype doesn't know about.)
4. Copy the **Web app URL** (it ends in `/exec`) and put it in `SHEET_URL` in `src/research.ts`. Push, and the site rebuilds itself.

The URL is public in the site's code, so anyone determined could add junk rows. Delete them if that happens.

## Before running the study

Run one pilot through Optimal Workshop on a phone. Check that 2.2 opens with the draft from 2.1, and that rows show up in the sheet.

---

# Luxury Trip Planner prototype ("Shape")

Local copy of the Figma Make file **Luxury Trip Planner**
(https://www.figma.com/make/TQQQQHRTnjtxHdtkxnzJHq/Luxury-Trip-Planner), pulled on 2026-12-07.

Run it:

```sh
cd docs/features/luxury-trip-planner/prototype
npm install
npx vite            # http://localhost:5190
```

Build it, as Vercel does (output in `dist/`):

```sh
npm run build
npm run preview     # serves the build at http://localhost:5190
```

### Hosting on Vercel

`vercel.json` has the settings: Vite, `npm run build`, output `dist`, and every path sent to the app, so `/task-2` and the facilitator link work. Set the Vercel project's **Root Directory** to `docs/features/luxury-trip-planner/prototype`. If the project is connected to the aurora-ta repo, set **Ignored Build Step** to `git diff --quiet HEAD^ HEAD -- .`, so it only redeploys when the prototype changes. To deploy from a laptop instead, run `npx vercel --prod` in this folder.

Images, video and fonts are in `public/` (`public/assets/`, `public/fonts/`). They're served at `/assets/...` and `/fonts/...`, and copied into the build as they are.

Links:

- `/`: Task 1, the Japan page, view only. This is the home link participants get first.
- `/task-2`: Task 2, search already open. Below the phone there's a "Go back to the start of Task 2" link in case people get stuck.
- The facilitator link (ask the team for it): the facilitator view, with the screen list and links to both tasks. It isn't linked from anywhere participants can see. It's hidden, not password-protected, so share it only with the team.

Any other path opens Task 1. There's no free-roam participant link.

**What's changed since the Figma version: see [CHANGELOG.md](./CHANGELOG.md).**

- `index.html` + `src/` is the React app (search → trip planner → itinerary → advisor). The left nav jumps to any screen.
- The Make file also bundled a snapshot of the search enhancements prototype (`search.html`, `desktop.html`). It was removed in version 5 because the app doesn't use it. The current search prototype is in `docs/features/search-enhancements/prototype/`.
- Version 1 of `src/` was a byte-for-byte copy of the Make source. Version 2 changes it (see the change log). `vite.config.ts` and `package.json` are simplified, because the Make config loads Figma-internal plugins that aren't exported.
- Most images, the Mt Fuji video and the fonts are the same files as the search prototype's (spot-checked by hash). `public/assets/shape/` came from the Make file. Version 2 assets are listed in the change log.
