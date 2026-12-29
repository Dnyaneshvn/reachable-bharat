import Image from "next/image";
import Link from "next/link";
import { LinkButton } from "@/components/Button.tsx";
import { Logo } from "@/components/Logo.tsx";
import { Voice } from "@/components/Voice.tsx";
import { GuideCall, JudgePhone, Reveal } from "./judges/Interactive.tsx";
import css from "./JudgeGuide.module.css";

const ITEM = "750 W drill machine";
const APP = `/app?${new URLSearchParams({ item: ITEM })}`;
const REPLAY = "/replay/pune-budget";
const TEASER = "https://x.com/dnyaneshstwt/status/2136751683137065333";
const REPO = "https://github.com/Dnyaneshvn/reachable-bharat";

const steps = [
  {
    title: "Tell Reachable what you need",
    copy: "Type the item, say it, or upload a photo of its label. Choose Narhe, Pune and set a ₹3,000 budget for this example. Reachable asks for any details it still needs.",
    detail: "750 W drill · Narhe, Pune · Up to ₹3,000",
    image: "search",
    alt: "The Reachable search form with a 750 W drill, Narhe in Pune, and a ₹3,000 budget.",
    link: APP,
    action: "Open the app with this item",
  },
  {
    title: "Follow the calls",
    copy: "Reachable looks up nearby shops and calls them one at a time. The agent introduces itself as AI, asks about stock and price, and can follow a referral. It asks you before looking farther.",
    detail: "In this replay, the buyer approves a search in Katraj after hearing a price above budget.",
    image: "call",
    alt: "A Marathi call with Bhakkam Hardware, with captions and the shop highlighted on the map.",
    link: `${REPLAY}?at=70`,
    action: "See where the buyer is asked",
  },
  {
    title: "See what was confirmed",
    copy: "The result shows who has the item, the price they quoted, and the calls behind it. A missed call stays unknown. In this search, Dongarmatha Hardware confirms three drills in stock.",
    detail: "₹2,650 at Dongarmatha Hardware, Katraj",
    image: "result",
    alt: "The search result shows Dongarmatha Hardware at ₹2,650 and the over-budget quote at ₹4,200.",
    link: `${REPLAY}?at=104`,
    action: "Open the result and transcript",
  },
] as const;

const products = [
  {
    stage: "At the search box",
    entries: [
      ["Dictate", "Turns a spoken request into text the buyer can edit."],
      ["Document AI", "Reads the item name and specs from a photo of a label or bill."],
      ["Sarvam 105B", "Turns the request into a brief, asks follow-up questions, runs the conversation, and summarizes the search."],
    ],
  },
  {
    stage: "On the call",
    entries: [
      ["Saaras v4", "Transcribes the shopkeeper’s speech in the LiveKit call, even when languages mix."],
      ["Bulbul v4 Flash", "Speaks for Reachable in the language the shopkeeper is using."],
      ["Mayura", "Translates call turns and summaries so the buyer can follow along."],
      ["Sarvam Prism", "Checks the transcript for evidence of stock and a confirmed price before Reachable reports the verdict."],
      ["Voice Agents", "Phones real shops for invited buyers and powers the test call to your own phone."],
      ["Token Factory", "Supplies a backup model if 105B fails or stalls during a LiveKit call."],
    ],
  },
  {
    stage: "Beyond one search",
    entries: [
      ["Cowork", "Schedules repeat searches and prepares a short report. The integration is built and tested offline."],
      ["Content Studio", "Dubbed shopkeeper turns from the Marathi demo into English and Hindi for the demo films."],
    ],
  },
] as const;

export function JudgeGuide() {
  return (
    <div className={css.page} lang="en">
      <header className={css.hero}>
        <div className={css.sky} aria-hidden="true" />
        <div className={css.top}>
          <Link href="/" className={css.brand} aria-label="Reachable home"><Logo name="reachable" /></Link>
          <Link href="/app" className={css.topLink}>Open app <span aria-hidden="true">↗</span></Link>
        </div>
        <div className={css.intro}>
          <p className={css.kicker}>Judges’ guide</p>
          <h1>From a search to a shop’s answer.</h1>
          <p>Reachable phones local shops in their language to find out what’s in stock and what it costs.</p>
          <div className={css.actions}>
            <LinkButton href="#walkthrough" look="main">Follow a search</LinkButton>
            <LinkButton href="#try">Try a call</LinkButton>
          </div>
          <a className={css.teaser} href={TEASER}>Watch the 30-second teaser <span aria-hidden="true">↗</span></a>
        </div>
        <nav className={css.contents} aria-label="Guide sections">
          <a href="#walkthrough">Walkthrough</a>
          <a href="#try">Try a call</a>
          <a href="#sarvam">Built on Sarvam</a>
        </nav>
      </header>

      <main>
        <section className={css.section} id="walkthrough" aria-labelledby="walkthrough-title">
          <Reveal className={css.sectionIntro}>
            <div>
              <p className={css.kicker}>Recorded demo · Simulated shops</p>
              <h2 id="walkthrough-title">A drill in Narhe, Pune</h2>
              <p>The agent calls three simulated shops. Hear the Marathi calls with English captions in the full replay.</p>
            </div>
            <LinkButton href={REPLAY}>Watch the full search</LinkButton>
          </Reveal>
          <ol className={css.steps}>
            {steps.map((step, i) => (
              <li key={step.image}>
                <Reveal className={css.step}>
                  <div className={css.stepCopy}>
                    <span className={css.stepNumber} aria-hidden="true">0{i + 1}</span>
                    <h3>{step.title}</h3>
                    <p>{step.copy}</p>
                    <p className={css.detail}>{step.detail}</p>
                    <Link className={css.textLink} href={step.link}>{step.action} <span aria-hidden="true">↗</span></Link>
                    {step.image === "call" && <GuideCall />}
                  </div>
                  <figure className={css.frame}>
                    <Image src={`/judges/${step.image}.webp`} alt={step.alt} width={1320} height={840} sizes="(max-width: 790px) 90vw, (max-width: 1440px) 52vw, 745px" />
                  </figure>
                </Reveal>
              </li>
            ))}
          </ol>
        </section>

        <section className={css.try} id="try" aria-labelledby="try-title">
          <Reveal className={css.tryGrid}>
            <div>
              <p className={css.kicker}>Live test</p>
              <h2 id="try-title">Be the shopkeeper.</h2>
              <p>Reachable will ask for a 750 W drill. Tell it if you have one, give a price, and see what it understood. An answered phone test shows the transcript and offers playback when the recording is available.</p>
              <blockquote className={css.answer}>
                <Voice text="Yes, I have it for 2,650 rupees." />
                <p>“Yes, I have it for ₹2,650.”</p>
              </blockquote>
            </div>
            <JudgePhone item={ITEM} />
          </Reveal>
        </section>

        <section className={css.section} id="sarvam" aria-labelledby="sarvam-title">
          <Reveal className={css.sectionIntro}>
            <div>
              <p className={css.kicker}>Built on Sarvam</p>
              <h2 id="sarvam-title">Where all 11 products fit</h2>
            </div>
          </Reveal>
          <div className={css.products}>
            {products.map(({ stage, entries }) => (
              <Reveal key={stage} className={css.productGroup}>
                <h3>{stage}</h3>
                <dl>
                  {entries.map(([name, job]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{job}</dd>
                    </div>
                  ))}
                </dl>
              </Reveal>
            ))}
          </div>
          <a className={css.textLink} href={`${REPO}/blob/main/docs/SARVAM.md`}>Read the integration notes <span aria-hidden="true">↗</span></a>
        </section>
      </main>

      <footer className={css.footer}>
        <Link href="/" className={css.brand} aria-label="Reachable home"><Logo name="reachable" /></Link>
        <div><a href={REPO}>Source code</a><a href="https://earthobservatory.nasa.gov/features/NightLights">Night lights by NASA</a><Link href="/app">Open app</Link></div>
      </footer>
    </div>
  );
}
