"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button, LinkButton } from "@/components/Button.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { useSpeaks } from "@/lib/speaks/use-speaks.ts";
import { MAX_ITEM } from "@/lib/live/api.ts";
import { useTryCall, type TryProblem } from "@/lib/live/use-try-call.ts";
import { RunStage } from "./RunStage.tsx";
import css from "./TryView.module.css";

const REPLAY = "/replay/phaltan-net-found";
const IDEAS = ["try.idea.price", "try.idea.refer", "try.idea.repeat", "try.idea.busy"] as const;
// Every language the calls speak, each in its own script. Marathi first: Phaltan speaks it.
const SPOKEN = [
  ["mr", "मराठी"], ["hi", "हिंदी"], ["en", "English"], ["ta", "தமிழ்"], ["te", "తెలుగు"], ["kn", "ಕನ್ನಡ"],
  ["bn", "বাংলা"], ["gu", "ગુજરાતી"], ["ml", "മലയാളം"], ["pa", "ਪੰਜਾਬੀ"], ["od", "ଓଡ଼ିଆ"],
] as const;
type CallLang = (typeof SPOKEN)[number][0];
const isCallLang = (v: unknown): v is CallLang => SPOKEN.some(([code]) => code === v);
const nothing = () => {};

/** The agent phones the visitor, who plays the shopkeeper. Same map, same card, same events as a real search. */
export function TryView() {
  const [lang, setLang] = useLang();
  const t = useMemo(() => translator(lang), [lang]);
  const call = useTryCall();
  const { status, problem, state, clock, levels } = call;
  const [item, setItem] = useState("");
  // What was picked on the landing, or the page's own language, until the visitor picks another for the call.
  const [picked, setPicked] = useState<CallLang | null>(null);
  const [heard] = useSpeaks();
  const speaks: CallLang = picked ?? (isCallLang(heard) ? heard : lang);

  // What was typed on the landing page.
  useEffect(() => { setItem(new URLSearchParams(location.search).get("item")?.slice(0, MAX_ITEM) ?? ""); }, []);

  const start = (e?: FormEvent) => {
    e?.preventDefault();
    void call.start({ lang: `${speaks}-IN`, item: item.trim() });
  };
  const said = problem && t(`try.error.${problem.kind}`, problem.kind === "busy" ? { minutes: problem.minutes } : {});
  const busy = status !== "idle" && status !== "done";
  // Until it rings there is no call to show, so the invitation stays.
  const ringing = state.calls.length > 0 && status !== "idle";

  const invitation = (
    <form className={css.invite} onSubmit={start}>
      <h1>{t("try.title")}</h1>
      <p className={css.line}>{t("try.line")}</p>
      <label htmlFor="item">{t("try.item")}</label>
      <input
        id="item" type="text" autoComplete="off" maxLength={MAX_ITEM} disabled={busy}
        placeholder={t("try.example")} value={item} onChange={(e) => setItem(e.target.value)}
      />
      <div className={css.speaks}>
        <label htmlFor="speaks">{t("try.speaks")}</label>
        <select id="speaks" disabled={busy} value={speaks} aria-describedby="speaks-note"
          onChange={(e) => { if (isCallLang(e.target.value)) setPicked(e.target.value); }}>
          {SPOKEN.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
        </select>
        <p id="speaks-note">{t("try.speaks.note")}</p>
      </div>
      <div className={css.act}>
        <Button type="submit" disabled={busy}>{t(status === "asking" ? "try.asking" : busy ? "try.connecting" : "try.start")}</Button>
        <p>{t("try.mic")}</p>
      </div>
      <Trouble problem={problem} said={said} watch={t("try.watch")} />
      <h2>{t("try.ideas")}</h2>
      <ul>{IDEAS.map((k) => <li key={k}>{t(k)}</li>)}</ul>
    </form>
  );

  const actions = status === "done" ? (
    <>
      {said && <p role="alert" className={css.said}>{said}</p>}
      <Button onClick={() => start()}>{t("try.again")}</Button>
      <LinkButton href={REPLAY}>{t("try.watch")}</LinkButton>
    </>
  ) : status === "judging" ? <p role="status" className={css.said}>{t("try.judging")}</p> : status === "ringing" ? (
    <>
      <Button autoFocus onClick={call.answer}>{t("try.pickup")}</Button>
      <Button look="plain" onClick={call.hangUp}>{t("try.decline")}</Button>
      <p className={css.hint}>{t("try.ringing")}</p>
    </>
  ) : status === "connecting" ? null : (
    <>
      {call.muffled && <Button look="plain" onClick={call.unmuffle}>{t("try.sound")}</Button>}
      <Button onClick={call.hangUp}>{t("try.hangup")}</Button>
    </>
  );

  return (
    <RunStage
      {...{ state, clock, lang, setLang }}
      playing={status === "live"}
      levels={levels ?? undefined}
      // One call has no proposals to answer.
      answer={nothing}
      origin={t("map.buyer")}
      panel={ringing ? undefined : invitation}
      callActions={actions}
      after={<div className={css.after}>{actions}</div>}
    />
  );
}

function Trouble({ problem, said, watch }: { problem: TryProblem | null; said: string | null; watch: string }) {
  return (
    <div role="alert" className={css.trouble}>
      {problem && (
        <>
          <p>{said}</p>
          {problem.kind !== "mic" && <LinkButton href={REPLAY}>{watch}</LinkButton>}
        </>
      )}
    </div>
  );
}
