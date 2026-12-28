"use client";

import { useEffect, useRef, useState } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { NightHero } from "./NightHero.tsx";
import { translator, type Translate } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { INVITE_KEY, forgetInvite, join, joinToken, keptInvite, type Invite } from "@/lib/live/invites.ts";
import css from "./WaitlistView.module.css";
import joinCss from "./JoinView.module.css";

export function JoinView() {
  const [lang, setLang] = useLang();
  const t = translator(lang);
  const [state, setState] = useState<Invite | "loading" | "invalid" | "forgot" | "error">("loading");
  // Strict Mode can replay the effect after the fragment has already been removed.
  const token = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let revision = 0;
    const read = async () => {
      const id = ++revision;
      if (location.hash || token.current === undefined) token.current = joinToken();
      setState("loading");
      try {
        const info = await join(token.current, () => id === revision);
        if (id === revision) setState(info ?? "invalid");
      } catch {
        if (id === revision) setState("error");
      }
    };
    const changed = (event: StorageEvent) => {
      if (event.key && event.key !== INVITE_KEY) return;
      token.current = keptInvite();
      if (token.current) void read();
      else { revision++; setState("forgot"); }
    };
    void read();
    window.addEventListener("storage", changed);
    window.addEventListener("hashchange", read);
    return () => {
      revision++;
      window.removeEventListener("storage", changed);
      window.removeEventListener("hashchange", read);
    };
  }, []);
  const forget = () => {
    try { forgetInvite(); token.current = null; setState("forgot"); } catch { setState("error"); }
  };
  return <main className={css.page} lang={lang}>
    <NightHero t={t} setLang={setLang}>
      <div className={joinCss.content} aria-live="polite">
        {typeof state === "object" ? <Welcome invite={state} forget={forget} t={t} /> : <>
          <h1>{t(`join.${state}`)}</h1>
          {state !== "loading" && <div className={joinCss.links}>
            {state === "invalid" && <LinkButton look="main" href="/waitlist">{t("access.ask")}</LinkButton>}
            <LinkButton href="/app">{t("access.demo")}</LinkButton>
          </div>}
        </>}
      </div>
    </NightHero>
  </main>;
}

export function Welcome({ invite, forget, t }: { invite: Invite; forget(): void; t: Translate }) {
  const { per_day, left_today, kind } = invite;
  return <>
    <h1>{t("join.title")}</h1>
    <p className={css.intro}>{t("join.info", { limit: per_day })}</p>
    <div className={joinCss.quota}>
      {t("invite.left", { left: left_today, limit: per_day })}
      <div aria-hidden="true">
        {Array.from({ length: per_day }, (_, i) => <span key={i} data-left={i < left_today} />)}
      </div>
    </div>
    <ol className={joinCss.steps}>
      <li>{t("join.place")}</li>
      <li>{t("join.need")}</li>
      <li>{t(kind === "person" && per_day <= 5 ? "join.single" : "join.tap")}</li>
    </ol>
    <p className={joinCss.explain}>{t("join.rings")}</p>
    <LinkButton look="main" href="/app?mode=real">{t("join.start")}</LinkButton>
    <p className={joinCss.note}>{t("join.disclosure")}</p>
    {kind === "reviewers" && <p className={joinCss.thanks}>{t("join.thanks")}</p>}
    <button type="button" className={joinCss.forget} onClick={forget}>{t("join.forget")}</button>
  </>;
}
