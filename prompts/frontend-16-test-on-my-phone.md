# frontend-16: "Test it on your phone": the buyer's own phone rings and they play the shopkeeper

Same rules as frontend-15: work in `apps/web` only, don't touch `apps/agent/`, don't commit, never run
`git checkout` / `git stash` / `git reset`. **Never place a real call while testing.** Use vitest and a local dev server
with mocked API answers. New strings go in en/mr/hi. Do this after frontend-15, or together with it.

The backend is done and uncommitted. Read `docs/API.md` → `POST /api/real-search/self`.

## What it is

Anyone with an invite can test the whole real flow on their own phone: they type their mobile number, their phone
rings from Reachable, and they talk as if they run a shop. They then see the same result page: the map, the
verdict, "What they said". It's for demos and judges when real shops don't pick up.

## 1. Where it appears (Real shops only, invite holders only)

- **On the Real shops form,** under the tick list (and under "No shops found" when the lookup finds none), add a quiet
  secondary link: **"Or test it on your phone"**. It opens a small inline panel in the same sheet. Add no new screen.
- **On `RealSearchView`,** next to frontend-15's "Be the shopkeeper yourself" link (shown when a search is over with
  no match), add **"Or get a real call on your phone"**. It opens the same panel prefilled with that search's item,
  budget and place. It can go to `/app?mode=real` with the draft from frontend-15 part 5, and open the panel there.
- Hidden without an invite. Invite holders without calls left see the panel disabled with the "no calls left" line.

## 2. The panel

- Title: **"Test it on your phone"**.
- Line: "Reachable will call you. Answer as if you run a shop in {place}: say if you have {item}, and a price."
- **Mobile number** input: `type="tel"`, `inputMode="numeric"`, `autoComplete="tel"`, placeholder `98XXXXXXXX`.
  Accept spaces and +91. Don't store it anywhere in the browser: no localStorage, no URL, no logs.
- Two required ticks:
  - "This is my own number."
  - The same consent text as the shop list ("I agree that an AI assistant will call… recorded").
- Button **"Call my phone"**. It's disabled until the number has 10 digits and both boxes are ticked. Then
  `POST /api/real-search/self` with `{item, place, lang, budget_inr?, phone, consent: true, own_number: true}` and the
  invite header, as `startRealSearch` sends it.
- On 201: a full page load to `status_url` (`location.assign`, **not** `router.push`: the key is in the `#t=` fragment).
- Errors, shown inline:
  - `invalid_number`: "That isn't a whole Indian mobile number."
  - `other_number`: "This invite already uses another number for test calls."
  - `self_cap`: "Two test calls a day. Try again tomorrow."
  - `invite_cap`: "You've used all your real calls for today."
  - `shops_closed`: the existing calling-hours line.
  - Anything else: the generic error.
- Clear the number field after a successful send.

## 3. The result page for a test call (`own_phone: true`)

- Above the item, a small label: **"Test call to your phone"**.
- The one call row is named "Your phone". Show it at the place, without a distance.
- When it ends, the usual verdict and "What they said".
- Don't show "Search again", the look-farther question, or the shopkeeper links. Show **"Try with real shops"** instead,
  which goes to Real shops with the draft.

## Wording

| en | mr | hi |
|---|---|---|
| Or test it on your phone | किंवा तुमच्या फोनवर करून पाहा | या अपने फ़ोन पर आज़माएँ |
| Or get a real call on your phone | किंवा तुमच्या फोनवर खरा कॉल घ्या | या अपने फ़ोन पर असली कॉल पाएँ |
| Test it on your phone | तुमच्या फोनवर करून पाहा | अपने फ़ोन पर आज़माएँ |
| Reachable will call you. Answer as if you run a shop in {place}: say if you have {item}, and a price. | रीचेबल तुम्हाला फोन करेल. {place} मध्ये तुमचं दुकान आहे असं समजून उत्तर द्या: {item} आहे का, आणि किंमत किती. | रीचेबल आपको फ़ोन करेगा। मानिए {place} में आपकी दुकान है: बताइए {item} है या नहीं, और क़ीमत क्या है। |
| Mobile number | मोबाईल नंबर | मोबाइल नंबर |
| This is my own number. | हा माझाच नंबर आहे. | यह मेरा ही नंबर है। |
| Call my phone | माझ्या फोनवर कॉल करा | मेरे फ़ोन पर कॉल करें |
| That isn't a whole Indian mobile number. | हा पूर्ण भारतीय मोबाईल नंबर नाही. | यह पूरा भारतीय मोबाइल नंबर नहीं है। |
| This invite already uses another number for test calls. | या इन्व्हाइटवर आधीच दुसरा नंबर वापरला आहे. | इस इनवाइट पर पहले से दूसरा नंबर इस्तेमाल हो चुका है। |
| Two test calls a day. Try again tomorrow. | दिवसाला दोन टेस्ट कॉल. उद्या पुन्हा करून पाहा. | दिन में दो टेस्ट कॉल। कल फिर आज़माएँ। |
| Test call to your phone | तुमच्या फोनवर टेस्ट कॉल | आपके फ़ोन पर टेस्ट कॉल |
| Try with real shops | खऱ्या दुकानांसोबत करून पाहा | असली दुकानों के साथ आज़माएँ |

## Checks and report

- `npx tsc --noEmit`, `npx vitest run` and `npx next build` all pass.
- Add vitest cases:
  - the button stays disabled until there are 10 digits and both ticks;
  - the body sent has `own_number: true`, and the number isn't written to localStorage;
  - each error code shows its line;
  - an `own_phone` result shows the label and "Try with real shops", and no "Search again".
- Screenshots in `design/review/real-search-map/f16-*.png`:
  1. the panel on the Real shops form;
  2. the panel with an error, in Marathi;
  3. the result page of a test call, connected, with "What they said".
- Report: files changed, check results, screenshots, anything you chose differently. Update `notes/HANDOFF.md` briefly.
