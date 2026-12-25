"use client";

import { reduceAll, type CallTurn, type RunEvent } from "@reachable/run";
import { useMemo, useRef, type ReactNode } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { ConsentCard } from "@/components/ConsentCard.tsx";
import { Ledger } from "@/components/Ledger.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { storySteps, type StepName } from "@/lib/run/story.ts";
import { storyShot } from "../shots.ts";
import css from "./HowItRuns.module.css";
import { useOnScreen, useSteps } from "./use-story.ts";

const nothing = () => {};

/** Two recorded searches, played by scrolling: the map shows exactly the events the reader has passed. */
export function HowItRuns({ found, widen, t }: { found: RunEvent[]; widen: RunEvent[]; t: Translate }) {
  const steps = useMemo(() => storySteps(found, widen), [found, widen]);
  const [list, at] = useSteps(steps);
  const step = steps[at.step]!;
  const state = useMemo(() => reduceAll(step.events.slice(0, at.count)), [step, at.count]);

  // The second map is only built when the reader gets close to it.
  const box = useRef<HTMLDivElement>(null);
  const near = useOnScreen(box, "80% 0px");
  const seen = useOnScreen(box);
  const built = useRef(false);
  built.current ||= near;

  const extra = useMemo((): Partial<Record<StepName, ReactNode>> => {
    const [, refer, ask, ledger] = steps;
    const named = refer!.events.findIndex((e) => e.type === "referral.captured");
    const tip = refer!.events.slice(0, named).findLast((e): e is CallTurn => e.type === "call.turn" && e.final && e.speaker === "shop" && e.text.length > 40);
    const asked = ask!.events[ask!.to - 1]!;
    const answer = ledger!.events[ledger!.to - 1]!;
    return {
      refer: tip && (
        <blockquote className={css.quote}>
          <p lang={tip.lang}>{tip.text}</p>
          {tip.gloss_en && <p lang="en">{tip.gloss_en}</p>}
        </blockquote>
      ),
      ask: (
        <div className={css.card}>
          <ConsentCard state={reduceAll(ask!.events.slice(0, ask!.to))} answer={nothing} t={t} instead={<LinkButton on="paper" look="main" href={`/replay/${asked.run}?at=${asked.seq}`}>{t("how.ask.link")}</LinkButton>} />
        </div>
      ),
      ledger: (
        <div className={css.card}>
          <Ledger state={reduceAll(ledger!.events.slice(0, ledger!.to))} top={3} t={t}>
            <div className={css.whole}><LinkButton on="paper" href={`/replay/${answer.run}?at=${answer.seq}`}>{t("how.ledger.link")}</LinkButton></div>
          </Ledger>
        </div>
      ),
    };
  }, [steps, t]);

  return (
    <section id="how" className={css.how}>
      <header className={css.head}>
        <h2>{t("how.title")}</h2>
        <p>{t("how.note")}</p>
      </header>
      <div className={css.search}>
        <div ref={box} className={css.map}>
          {built.current && (
            <TownView state={state} speaking={null} frame={storyShot} flow={false} still={false} asleep={!seen} dim={step.name === "ask" && at.count === step.to} wide={at.step >= 2} t={t} />
          )}
          <MapCredit className={css.credit} />
        </div>
        <ol ref={list} className={css.steps}>
          {steps.map(({ name }) => (
            <li key={name} data-step={name}>
              <div className={css.step}>
                <h3>{t(`how.${name}.title`)}</h3>
                <p>{t(`how.${name}.text`)}</p>
                {extra[name]}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
