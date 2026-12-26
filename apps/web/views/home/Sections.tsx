"use client";

import type { VerdictSet } from "@reachable/run";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { Logo } from "@/components/Logo.tsx";
import { Mark } from "@/components/Mark.tsx";
import { VerdictRing } from "@/components/Verdict.tsx";
import { Voice } from "@/components/Voice.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { messages, rupees, shopName, townName, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import { inSpeech, say, type Speaks } from "@/lib/speaks/index.ts";
import { CallScore } from "./CallScore.tsx";
import { Heard } from "./Heard.tsx";
import type { Line, TestLines } from "@/lib/run/lines.ts";
import { outcomeTitle } from "@/lib/run/outcome.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import { markSeed } from "@/scene/model.ts";
import { Label } from "./Label.tsx";
import css from "./Sections.module.css";
import type from "./type.module.css";
import { useArrival } from "./use-story.ts";

const CODE = "https://github.com/Dnyaneshvn/reachable-bharat";
const MAKER = "Dnyanesh Nimbalkar";

/** The afternoon Reachable is for: three calls, and nothing to show for them. */
export function Why({ speaks, t }: { speaks: Speaks; t: Translate }) {
  const calls = useArrival<HTMLOListElement>();
  const told = [t("why.here"), null, t("why.size")];
  return (
    <section className={css.why}>
      <Label n={1}>{t("why.label")}</Label>
      <h2 className={type.mega}>{t("why.title")}</h2>
      <p className={`${css.lead} ${type.read}`}>{t("why.text")}</p>
      <ol ref={calls} className={css.calls}>
        {told.map((said, i) => (
          <li key={i} style={{ "--i": i } as CSSProperties}>
            <div className={css.sound}><span>{t("why.call", { n: i + 1 })}</span><Voice {...(said && { text: said })} /></div>
            {said ? <Told text={said} speaks={speaks} t={t} /> : <p className={`${type.quote} ${css.silence}`}>{t("why.silence")}</p>}
          </li>
        ))}
      </ol>
      <p className={css.pull}><span>{t("why.maps")}</span> {t("why.shelf")}</p>
    </section>
  );
}

/** What a shop said, in the shopkeeper's language and then in the reader's. */
function Told({ text, speaks, t }: { text: string; speaks: Speaks; t: Translate }) {
  const there = speaks === t.lang ? undefined : inSpeech(t.lang === "en" ? text : messages.en[text === t("why.here") ? "why.here" : "why.size"], speaks);
  return (
    <div className={css.told}>
      <Heard text={there ?? text} lang={there ? speaks : t.lang} className={`${type.quote} ${css.said}`} under={there && <p className={css.gloss}>{text}</p>} />
    </div>
  );
}

/** A line of the transcript. `marked`: its English words get a line under them, which is what the note beside it is about. `tied`: a hairline runs from it to the note in the margin. */
function Spoken({ line, speaks, tied = false, marked = false, t }: { line: Line; speaks: Speaks; tied?: boolean; marked?: boolean; t: Translate }) {
  const said = say(line, speaks);
  return (
    <div className={css.spoken} data-speaker={line.speaker}>
      <span className={css.speaker}>{t(`speaker.${line.speaker}`)}</span>
      <div className={css.tie}><Heard text={said.text} lang={said.lang} className={type.quote} {...(marked && said.lang !== "en" && { latin: css.english })} />{tied && <i />}</div>
      {said.gloss && <p lang="en" className={css.gloss}>{said.gloss}</p>}
    </div>
  );
}

function Outcome({ verdict, children, t }: { verdict: VerdictSet; children: ReactNode; t: Translate }) {
  return (
    <div className={css.outcome}>
      <div><VerdictRing seed={markSeed(verdict.run, "shop-1")} live={false} verdict={verdict} /></div>
      <p><b>{t(verdict.has_item === "no" ? "verdict.no" : "verdict.unknown")}</b><span>{children}</span></p>
    </div>
  );
}

/** What a phone call does to software, as notes in the margin of a real transcript. */
export function HardParts({ lines, speaks, shownIn, t }: { lines: TestLines; speaks: Speaks; shownIn: ReactNode; t: Translate }) {
  const items: { name: "mix" | "num" | "no"; run: string; shown: ReactNode }[] = [
    { name: "mix", run: lines.mixed.run, shown: <Spoken line={lines.mixed} speaks={speaks} tied marked t={t} /> },
    { name: "num", run: lines.mixed.run, shown: lines.numbers.map((l, i) => <Spoken key={l.text} line={l} speaks={speaks} tied={i === 0} t={t} />) },
    {
      name: "no", run: lines.no.run, shown: (
        <>
          <Spoken line={lines.no} speaks={speaks} tied t={t} />
          <Outcome verdict={lines.noVerdict} t={t}><b>{Math.round((lines.noVerdict.p_yes ?? 0) * 100)}%</b> {t("call.sure")}</Outcome>
          <div className={css.rang} />
          <Outcome verdict={lines.silentVerdict} t={t}>{t("status.no_answer")}</Outcome>
        </>
      ),
    },
  ];
  return (
    <section className={css.hard}>
      <Label n={3}>{t("hard.label")}</Label>
      <h2 className={type.mega}>{t("hard.title")}</h2>
      <div className={css.source}><p>{t("hard.note")}{speaks !== "mr" && ` ${t("hello.source")}`}</p>{shownIn}</div>
      <ol>
        {items.map(({ name, run, shown }) => (
          <li key={name}>
            <div className={css.shown}>{shown}</div>
            <aside className={css.note}>
              <h3>{t(`hard.${name}.title`)}</h3>
              <p>{t(`hard.${name}.text`)}</p>
              <Link href={`/replay/${run}`}>{t("hard.watch")}</Link>
            </aside>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Who does what, on one call from hello to verdict. */
export function BuiltOn({ lines, speaks, shownIn, t }: { lines: TestLines; speaks: Speaks; shownIn: ReactNode; t: Translate }) {
  return (
    <section data-way="score" className={css.built}>
      <Label n={4}>{t("built.label")}</Label>
      <h2 className={type.mega}>{t("built.title")}</h2>
      <p className={`${css.lead} ${type.read}`}>{t("built.text")}</p>
      <div className={css.choose}>{shownIn}</div>
      <CallScore score={lines.score} verdict={lines.yesVerdict} speaks={speaks} t={t} />
      <p className={css.cost}>{t("built.cost")}</p>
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
      <Label n={6}>{t("watch.label")}</Label>
      <h2 className={type.mega}>{t("watch.title")}</h2>
      <div data-way="goal" className={css.take}>
        <p className={type.read}>{t("watch.try")}</p>
        <LinkButton href="/try" look="main">{t("watch.go")}</LinkButton>
        <p className={css.own}><Link href="/app">{t("ask.own")}</Link></p>
      </div>
      <div className={css.runs}>
        <h3>{t("watch.list")}</h3>
        <ul>{demos.map((r) => row(r, t.lang === "en" ? r.item_en ?? r.item : r.item, how(r)))}</ul>
      </div>
      <div className={css.runs}>
        <h3>{t("synthetic.group")}</h3>
        <ul>{recordings.map((r) => r.test && row(r, outcomeTitle(r.test, t), null))}</ul>
      </div>
    </section>
  );
}

export function Footer({ setLang, t }: { setLang(lang: UiLang): void; t: Translate }) {
  return (
    <footer className={css.foot}>
      <div><p className={css.brand}><Logo name={t("brand")} /></p><p>{t("foot.honest")}</p><LangSwitch setLang={setLang} t={t} /></div>
      <ul>
        <li><a href={CODE}>{t("foot.code")}</a></li>
        <li lang="en"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></li>
        <li lang="en"><a href="https://github.com/microsoft/GlobalMLBuildingFootprints">Buildings: Microsoft, ODbL</a></li>
        <li lang="en"><a href="https://earthobservatory.nasa.gov/features/NightLights">Night lights: NASA Earth Observatory</a></li>
        <li>{t("foot.by", { name: MAKER })}</li>
      </ul>
    </footer>
  );
}
