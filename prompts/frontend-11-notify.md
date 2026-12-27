# Frontend 11: tell the buyer how long, and tell them when it's done

## Why
A first-time user (a teacher, never seen Reachable) ran a search and asked: "How much time does it take?"
Then: "It would be better if I got a notification." A search takes a few minutes, so people leave the tab.
They shouldn't have to watch it.

## What to build (in `/app`, `views/app/`)

1. **Say how long, when the search starts.** Under the search title, one quiet line:
   "Usually a few minutes, about 30 seconds a shop. You can leave this tab."
   (Real numbers: the Coimbatore run was 5 calls in 3 min 12 s; calls are 20–35 s.)
   Keep the elapsed time that is already shown.

2. **"Tell me when it's done" button**, next to that line.
   - Ask for notification permission **only when this button is clicked**, never on page load.
   - Granted: the button becomes "We'll tell you" (no button). Denied or unsupported: hide it and rely on 3.
   - Remember the choice in localStorage so the next search doesn't ask again.

3. **When the run ends**, if the tab is hidden:
   - A browser notification. Title and body from the result, the same words the result card uses:
     Found: "Vaanavil Hardware has it, ₹2,600" · Over budget: "Not found within ₹2,500" ·
     Not found / Stopped: the result line. Never green "Found" wording for an over-budget result.
   - Clicking it focuses the tab and shows the result.
   - Always (permission or not): the tab title becomes "Found · Reachable" / "Not found · Reachable" until the tab
     is seen again.

4. **When the agent asks the buyer something mid-search** (a question, or "go farther?"), the search waits for
   them. That matters more than the end: notify "Reachable has a question for you" with the question text, and
   set the tab title to "Question · Reachable". Clicking focuses the tab on the question.

5. **Languages:** en, mr, hi strings in `lib/i18n/`, in the same plain voice as the rest of the app.

## Rules
- No notification while the tab is visible: the screen already shows it.
- No service worker, no push server, no new backend. The page's own Notification API only.
- iPhone Safari only allows notifications for sites added to the Home Screen. There, the tab title is the fallback;
  don't show a button that can't work.
- Demo and replayed searches: no notifications for replays, only for a live run.

## Tests and report
- Tests: permission asked only on click; notification only when hidden; the over-budget text; the question
  notification; the tab title resets when the tab is seen; replays don't notify.
- typecheck, tests, `next build`.
- Screenshots: desktop and phone, English and Marathi: the time line with the button, and a notification
  (a screenshot of the OS notification is fine).
- No Sarvam credits beyond one live search to check it end to end. Don't commit. Report when done.
