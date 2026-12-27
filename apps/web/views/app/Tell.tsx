"use client";

import { useState } from "react";
import { useTell, type Tell as TellState } from "@/lib/app/notify.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import css from "./RunPage.module.css";

/** How long a search takes, and the offer to say when it is done. The browser is asked only when the button is pressed. */
export function Tell({ t }: { t: Translate }) {
  const [tell, ask] = useTell();
  return <TellLine tell={tell} ask={ask} t={t} />;
}

export function TellLine({ tell, ask, t }: { tell: TellState; ask(): void; t: Translate }) {
  const [asking, setAsking] = useState(false);
  return (
    <p className={css.tell}>
      <span>{t("notify.time")}</span>
      {tell === "ask" && <button type="button" disabled={asking} onClick={() => { setAsking(true); ask(); }}>{t("notify.ask")}</button>}
      {tell === "on" && <b>{t("notify.on")}</b>}
    </p>
  );
}
