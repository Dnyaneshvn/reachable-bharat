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
    copy: "Type the item, say it, or upload a photo of its label. Choose Bengaluru, Karnataka and add a budget if you have one. With a real-call invite, select Find shops.",
    image: "search",
    height: 812,
    alt: "The current Reachable app with a 750 W drill machine, Bengaluru selected, and Find shops available.",
  },
  {
    title: "Choose which shops to call",
    copy: "Review the shops Reachable found, pick the ones you want it to call, and agree to the AI calls and recording. Then select Call selected shops.",
    image: "review",
    height: 812,
    alt: "Five Bengaluru shops listed beside the map with selection boxes and a call consent checkbox.",
  },
  {
    title: "Follow the call",
    copy: "The map shows who Reachable is calling. When a shop answers, the agent says it’s AI, asks if the item is in stock, and checks the price or asks for a referral.",
    image: "call",
    height: 813,
    alt: "A real call to Lakshmi Hardware in Bengaluru, with the shop linked on the map and the status marked Calling.",
  },
  {
    title: "Read the outcome and decide what’s next",
    copy: "Lakshmi Hardware didn’t pick up, so its stock stayed unknown. Reachable paused and asked whether to look farther around Jayanagar 3 East Block.",
    image: "result",
    height: 820,
    alt: "The call is marked Didn’t pick up, and Reachable asks for permission to look farther around Jayanagar 3 East Block.",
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
        <div className={css.top}>
          <Link href="/" className={css.brand} aria-label="Reachable home"><Logo name="reachable" /></Link>
          <Link href="/app" className={css.topLink}>Open app <span aria-hidden="true">↗</span></Link>
        </div>
        <div className={css.intro}>
          <div>
            <p className={css.kicker}>Judges’ guide</p>
            <h1>From a search to a shop’s answer.</h1>
          </div>
          <div className={css.introActions}>
            <p>Reachable phones local shops in their language to find out what’s in stock and what it costs.</p>
            <div className={css.actions}>
              <LinkButton href="#walkthrough" look="main">Follow a search</LinkButton>
              <LinkButton href="#try">Try a call</LinkButton>
            </div>
            <a className={css.teaser} href={TEASER}>Watch the 30-second teaser <span aria-hidden="true">↗</span></a>
          </div>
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
              <p className={css.kicker}>Real search · Bengaluru</p>
              <h2 id="walkthrough-title">Finding a 750 W drill</h2>
              <p>Follow a live search from the first request to the buyer’s next decision.</p>
            </div>
            <LinkButton href={APP}>Open the app with this item</LinkButton>
          </Reveal>
          <ol className={css.steps}>
            {steps.map((step, i) => (
              <li key={step.image}>
                <Reveal className={css.step}>
                  <div className={css.stepCopy}>
                    <span className={css.stepNumber} aria-hidden="true">0{i + 1}</span>
                    <h3>{step.title}</h3>
                    <p>{step.copy}</p>
                  </div>
                  <figure className={css.frame}>
                    <Image src={`/judges/bengaluru-${step.image}.webp`} alt={step.alt} width={1460} height={step.height} sizes="(max-width: 790px) 90vw, (max-width: 1440px) 52vw, 745px" />
                  </figure>
                </Reveal>
              </li>
            ))}
          </ol>
          <Reveal className={css.recorded}>
            <div>
              <p className={css.kicker}>Recorded demo · Simulated shops</p>
              <h3>A search that finds the drill</h3>
              <p>In the Pune demo, Dongarmatha Hardware confirms three in stock at ₹2,650. The Marathi calls have English captions.</p>
              <GuideCall />
            </div>
            <LinkButton href={REPLAY}>Watch the full search</LinkButton>
          </Reveal>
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
          <figure className={`${css.frame} ${css.phoneShot}`}>
            <Image src="/judges/bengaluru-own-phone.webp" alt="The own-phone test in the app, with a blank number field and two consent checkboxes." width={1460} height={815} sizes="(max-width: 790px) 90vw, (max-width: 1440px) 52vw, 745px" />
          </figure>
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
        <div><a href={REPO}>Source code</a><Link href="/app">Open app</Link></div>
      </footer>
    </div>
  );
}
