"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { Mark } from "@/components/Mark.tsx";
import { VerdictRing } from "@/components/Verdict.tsx";
import { Voice } from "@/components/Voice.tsx";
import { rupees, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import type { Line, TestLines } from "@/lib/run/lines.ts";
import { outcomeTitle } from "@/lib/run/outcome.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { markSeed } from "@/scene/model.ts";
import css from "./Sections.module.css";
import { useArrival } from "./use-story.ts";

const CODE = "https://github.com/Dnyaneshvn/reachable-bharat";
const MAKER = "Dnyanesh Nimbalkar";

/** The afternoon Reachable is for: three calls, and nothing to show for them. */
export function Why({ t }: { t: Translate }) {
  const calls = useArrival<HTMLOListElement>();
  const told = [t("why.here"), null, t("why.size")];
  return (
    <section className={css.why}>
      <h2>{t("why.title")}</h2>
      <ol ref={calls} className={css.calls}>
        {told.map((said, i) => (
          <li key={i} style={{ "--i": i } as CSSProperties}>
            <span>{t("why.call", { n: i + 1 })}</span>
            <Voice {...(said && { text: said })} />
            {said ? <p>“{said}”</p> : <p className={css.silence}>{t("why.silence")}</p>}
          </li>
        ))}
      </ol>
      <p className={css.line}>{t("why.line")}</p>
    </section>
  );
}

function Quote({ line, t }: { line: Line; t: Translate }) {
  return (
    <div className={css.quote} data-speaker={line.speaker}>
      <span>{t(`speaker.${line.speaker}`)}</span>
      <p lang={line.lang}>{line.text}</p>
      {line.gloss !== line.text && <p lang="en">{line.gloss}</p>}
    </div>
  );
}

/** Three things a phone call does to software, each with a line from a test call. */
export function HardParts({ lines, t }: { lines: TestLines; t: Translate }) {
  const items: { name: "mix" | "num" | "no"; run: string; shown: ReactNode }[] = [
    { name: "mix", run: lines.mixed.run, shown: <Quote line={lines.mixed} t={t} /> },
    { name: "num", run: lines.mixed.run, shown: lines.numbers.map((l) => <Quote key={l.text} line={l} t={t} />) },
    {
      name: "no", run: lines.no.run, shown: (
        <div className={css.pair}>
          <div>
            <div className={css.ring}><VerdictRing seed={markSeed(lines.noVerdict.run, "shop-1")} live={false} verdict={lines.noVerdict} /></div>
            <div>
              <p className={css.verdict}>{t("verdict.no")}</p>
              <p className={css.chance}><b>{Math.round((lines.noVerdict.p_yes ?? 0) * 100)}%</b> {t("call.sure")}</p>
            </div>
            <Quote line={lines.no} t={t} />
          </div>
          <div>
            <div className={css.ring}><VerdictRing seed={markSeed(lines.silentVerdict.run, "shop-1")} live={false} verdict={lines.silentVerdict} /></div>
            <div>
              <p className={css.verdict}>{t("verdict.unknown")}</p>
              <p className={css.chance}>{t("status.no_answer")}</p>
            </div>
          </div>
        </div>
      ),
    },
  ];
  return (
    <section className={css.hard}>
      <header className={css.head}>
        <h2>{t("hard.title")}</h2>
        <p>{t("hard.note")}</p>
      </header>
      <ol>
        {items.map(({ name, run, shown }) => (
          <li key={name}>
            <div className={css.claim}>
              <h3>{t(`hard.${name}.title`)}</h3>
              <p>{t(`hard.${name}.text`)}</p>
              <Link href={`/replay/${run}`}>{t("hard.watch")}</Link>
            </div>
            <div className={css.shown}>{shown}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A page of the ledger again: who did what. Only the models `apps/agent` calls (settings.py, verdict.py). */
export function BuiltOn({ lines, t }: { lines: TestLines; t: Translate }) {
  const said = (l: Line) => <><p lang={l.lang}>{l.text}</p><p lang="en">{l.gloss}</p></>;
  const yes = lines.yesVerdict;
  const rows: { model: string; job: string; did: ReactNode }[] = [
    { model: "Saaras v4", job: t("built.stt"), did: said(lines.mixed) },
    { model: "Sarvam 105B", job: t("built.llm"), did: said(lines.question) },
    { model: "Bulbul v4 Flash", job: t("built.tts"), did: <><Voice text={lines.opening.text} speaker="agent" />{said(lines.opening)}</> },
    { model: "Sarvam Prism", job: t("built.prism"), did: <p className={css.number}><b>{Math.round((yes.p_yes ?? 0) * 100)}%</b> {t("call.sure")}</p> },
  ];
  return (
    <section className={css.built}>
      <header className={css.head}>
        <h2>{t("built.title")}</h2>
        <p>{t("built.text")}</p>
      </header>
      <dl>
        {rows.map(({ model, job, did }) => (
          <div key={model}>
            <dt lang="en">{model}</dt>
            <dd>{job}</dd>
            <dd className={css.did}>{did}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const DEMO_FIRST = ["phaltan-net-found", "phaltan-widen", "phaltan-declined"];
const place = (id: string) => (DEMO_FIRST.indexOf(id) + DEMO_FIRST.length + 1) % (DEMO_FIRST.length + 1);

export function Watch({ recordings, t }: { recordings: RecordingInfo[]; t: Translate }) {
  const demos = recordings.filter((r) => !r.test).sort((a, b) => place(a.id) - place(b.id));
  const how = ({ search }: RecordingInfo) => {
    if (!search) return null;
    if ("declined" in search) return t("watch.declined", { town: townName(search.declined, t.lang) });
    return t("watch.found", { shop: shopName(search.found, t.lang), price: search.price === null ? "" : rupees(search.price) });
  };
  const row = (r: RecordingInfo, title: string, line: string | null) => (
    <li key={r.id}>
      <Link href={`/replay/${r.id}`}>
        <span className={css.mark}>{r.mark && <Mark small seed={r.mark.seed} look={r.mark.look} />}</span>
        <span><b>{title}</b>{line && <span>{line}</span>}</span>
      </Link>
    </li>
  );
  return (
    <section className={css.watch}>
      <h2>{t("watch.title")}</h2>
      <div>
        <h3>{t("watch.list")}</h3>
        <ul>{demos.map((r) => row(r, t.lang === "en" ? r.item_en ?? r.item : r.item, how(r)))}</ul>
        <h3>{t("synthetic.group")}</h3>
        <ul>{recordings.map((r) => r.test && row(r, outcomeTitle(r.test, t), null))}</ul>
      </div>
      <div className={css.try}>
        <h3>{t("replay.try")}</h3>
        <p>{t("watch.try")}</p>
        <LinkButton href="/try" look="main">{t("watch.go")}</LinkButton>
      </div>
    </section>
  );
}

export function Footer({ t }: { t: Translate }) {
  return (
    <footer className={css.foot}>
      <p>{t("foot.honest")}</p>
      <ul>
        <li><a href={CODE}>{t("foot.code")}</a></li>
        <li lang="en"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></li>
        <li lang="en"><a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a></li>
        <li>{t("foot.by", { name: MAKER })}</li>
      </ul>
    </footer>
  );
}
