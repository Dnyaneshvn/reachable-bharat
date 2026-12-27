"use client";

import { reduceAll, type CallTurn, type RunEvent } from "@reachable/run";
import { useMemo, useRef, type ReactNode } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { ConsentCard } from "@/components/ConsentCard.tsx";
import { Ledger } from "@/components/Ledger.tsx";
import { MapCredit, TownView } from "@/components/TownView.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { townOf } from "@/lib/map/towns.ts";
import { inLanguage, type Speaks } from "@/lib/speaks/index.ts";
import { storySteps, type StepName } from "@/lib/run/story.ts";
import { storyShot } from "../shots.ts";
import css from "./HowItRuns.module.css";
import { HearCall } from "./HearCall.tsx";
import { Heard } from "./Heard.tsx";
import { Label } from "./Label.tsx";
import type from "./type.module.css";
import { useOnScreen, useSteps } from "./use-story.ts";

const nothing = () => {};

function Said({ turn }: { turn: CallTurn }) {
  return (
    <blockquote className={css.quote} data-speaker={turn.speaker}>
      <Heard text={turn.text} lang={turn.lang} under={turn.gloss_en && <p lang="en" className={css.gloss}>{turn.gloss_en}</p>} />
    </blockquote>
  );
}

/** One recorded search, played by scrolling: the map shows exactly the events the reader has passed. */
export function HowItRuns({ budget, speaks, shownIn, t }: { budget: RunEvent[]; speaks: Speaks; shownIn: ReactNode; t: Translate }) {
  const steps = useMemo(() => storySteps(inLanguage(budget, speaks)), [budget, speaks]);
  const start = useMemo(() => townOf(budget), [budget]);
  const [list, at] = useSteps(steps);
  const step = steps[at.step]!;
  const state = useMemo(() => reduceAll(step.events.slice(0, at.count)), [step, at.count]);

  // The second map is only built when the reader gets close to it.
  const box = useRef<HTMLElement>(null);
  const close = useOnScreen(box, "80% 0px");
  const seen = useOnScreen(box);
  const built = useRef(false);
  built.current ||= close;

  const extra = useMemo((): Partial<Record<StepName, ReactNode>> => {
    const [near, refer, ask, ledger] = steps;
    const hello = near!.events.find((e): e is CallTurn => e.type === "call.turn" && e.final && e.speaker === "agent");
    const named = refer!.events.findIndex((e) => e.type === "referral.captured");
    const tip = refer!.events.slice(0, named).findLast((e): e is CallTurn => e.type === "call.turn" && e.final && e.speaker === "shop" && e.text.length > 40);
    const asked = ask!.events[ask!.to - 1]!;
    const answer = ledger!.events[ledger!.to - 1]!;
    return {
      near: hello && <Said turn={hello} />,
      refer: tip && <Said turn={tip} />,
      ask: (
        <div className={css.card}>
          <ConsentCard state={reduceAll(ask!.events.slice(0, ask!.to))} answer={nothing} t={t} instead={<LinkButton look="main" href={`/replay/${asked.run}?at=${asked.seq}`}>{t("how.ask.link")}</LinkButton>} />
        </div>
      ),
      ledger: (
        <div className={css.card}>
          <Ledger state={reduceAll(ledger!.events.slice(0, ledger!.to))} top={2} t={t}>
            <div><LinkButton href={`/replay/${answer.run}?at=${answer.seq}`}>{t("how.ledger.link")}</LinkButton></div>
          </Ledger>
        </div>
      ),
    };
  }, [steps, t]);

  return (
    <section id="how" className={css.how}>
      <header className={css.head}>
        <Label n={2}>{t("how.label")}</Label>
        <h2 className={type.mega}>{t("how.title")}</h2>
        <p>{t("how.note")}</p>
        {shownIn}
        <HearCall t={t} />
      </header>
      <div data-way="search" className={css.search}>
        <figure ref={box} className={css.map}>
          <div className={css.frame}>
          {built.current && (
            <TownView state={state} speaking={null} frame={storyShot} flow={false} still={false} asleep={!seen} wide={at.step >= 2} {...(start && { start })} t={t} />
          )}
          <MapCredit className={css.credit} />
          </div>
          <figcaption aria-hidden="true">{t("how.caption", { fig: t(`how.${step.name}.fig`), title: t(`how.${step.name}.title`) })}</figcaption>
        </figure>
        <ol ref={list} className={css.steps}>
          {steps.map(({ name }) => (
            <li key={name} data-step={name}>
              <div className={css.step}>
                <h3 className="sr-only">{t(`how.${name}.title`)}</h3>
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
