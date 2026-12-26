"use client";

import { Mark } from "@/components/Mark.tsx";
import { forget, useSearches, type Kept } from "@/lib/app/searches.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import css from "./Searches.module.css";
import { Line } from "./Ask.tsx";

const LOOK = { found: "yes", exhausted: "no", declined: "no", stopped: "unknown", open: "unknown" } as const;

/** What was searched for in this browser. Nobody else has this list. */
export function Searches({ onOpen, t }: { onOpen(one: Kept): void; t: Translate }) {
  const all = useSearches();
  const day = new Intl.DateTimeFormat(`${t.lang}-IN-u-nu-latn`, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <section className={css.searches}>
      <h1 tabIndex={-1} data-focus="">{t("app.searches")}</h1>
      <p>{t("app.searches.note")}</p>
      {all.length === 0 && <p>{t("app.searches.none")}</p>}
      {all.length > 0 && <>
        <ul>
          {all.map((k) => (
            <Line key={k.id} mark={<Mark small seed={k.id} look={LOOK[k.outcome]} />} title={(t.lang === "en" && k.item_en) || k.item} onClick={() => onOpen(k)}>
              <b className={css.end} data-outcome={k.outcome}>{t(`app.end.${k.outcome}`)}</b>
              {" · "}{day.format(k.at)}{k.recording && ` · ${t("app.recorded")}`}
            </Line>
          ))}
        </ul>
        <button type="button" className={css.forget} onClick={forget}>{t("app.searches.forget")}</button>
      </>}
    </section>
  );
}
