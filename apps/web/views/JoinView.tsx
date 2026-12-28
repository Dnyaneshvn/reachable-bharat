"use client";

import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "@/components/Button.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { forgetInvite, join, joinToken, type Invite } from "@/lib/live/invites.ts";
import css from "./RequestView.module.css";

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
    void read();
    window.addEventListener("hashchange", read);
    return () => { revision++; window.removeEventListener("hashchange", read); };
  }, []);
  const forget = () => {
    try { forgetInvite(); token.current = null; setState("forgot"); } catch { setState("error"); }
  };
  return (
    <main className={css.page}>
      <header className={css.top}>
        <Logo name={t("brand")} />
        <LangSwitch setLang={setLang} t={t} />
      </header>
      <section className={css.sheet} aria-live="polite">
        {typeof state === "object" ? <>
          <h1 className={css.item}>{t("join.title")}</h1>
          <p className={css.say}>{t("join.info", { limit: state.per_day, left: state.left_today })}</p>
        </> : <h1 className={css.item}>{t(`join.${state}`)}</h1>}
        {state !== "loading" && <div className={css.actions}>
          <LinkButton look="main" href="/app">{t("join.find")}</LinkButton>
          {typeof state === "object" && <Button look="plain" onClick={forget}>{t("join.forget")}</Button>}
        </div>}
      </section>
    </main>
  );
}
