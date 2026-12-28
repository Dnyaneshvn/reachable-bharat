"use client";

import { useEffect, useRef, useState } from "react";
import { LinkButton } from "@/components/Button.tsx";
import { LangSwitch } from "@/components/LangSwitch.tsx";
import { Logo } from "@/components/Logo.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { accessToken, clearAccess, readAccess } from "@/lib/live/access.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import css from "./RequestView.module.css";

type State = Awaited<ReturnType<typeof readAccess>> | { status: "loading" | "missing" | "offline" };

export function AccessView({ id }: { id: string }) {
  const [lang, setLang] = useLang();
  const t = translator(lang);
  const [state, setState] = useState<State>({ status: "loading" });
  const token = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let revision = 0;
    const read = () => {
      clearTimeout(timer);
      const turn = ++revision;
      if (token.current === undefined || location.hash) token.current = accessToken();
      const key = token.current;
      if (!key) return setState({ status: "missing" });
      setState({ status: "loading" });
      const current = () => turn === revision;
      const poll = async () => {
        try {
          const next = await readAccess(id, key, current);
          if (!current()) return;
          if (next.status !== "waiting") clearAccess(id, key);
          setState(next);
          if (next.status !== "waiting") return;
        } catch (error) {
          if (!current()) return;
          if (error instanceof ApiProblem && error.code === "not_found") return setState({ status: "missing" });
          setState({ status: "offline" });
        }
        timer = setTimeout(poll, 30_000);
      };
      void poll();
    };
    read();
    window.addEventListener("hashchange", read);
    return () => { revision++; clearTimeout(timer); window.removeEventListener("hashchange", read); };
  }, [id]);

  return <main className={css.page}>
    <header className={css.top}><Logo name={t("brand")} /><LangSwitch setLang={setLang} t={t} /></header>
    <section className={`${css.sheet} ${css.join}`} aria-live="polite">
      <p className={css.kicker}>{t("access.title")}</p>
      <h1 className={css.item}>{state.status === "approved" ? t("access.approved", { limit: state.limit })
        : state.status === "invalid" ? t("join.invalid") : state.status === "offline" ? t("rs.offline")
        : state.status === "loading" ? t("rs.loading") : state.status === "missing" ? t("rs.nokey")
        : t(`access.${state.status}`)}</h1>
      {state.status === "waiting" && <p className={css.say}>{t("access.sent")} {t("access.refresh")}</p>}
      {state.status !== "loading" && <div className={css.actions}>
        <LinkButton look="main" href="/app">{t(state.status === "approved" ? "join.find" : "access.demo")}</LinkButton>
      </div>}
    </section>
  </main>;
}
