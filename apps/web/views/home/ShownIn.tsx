import type { Translate } from "@/lib/i18n/index.ts";
import { isSpeaks, SPEAKS, SPOKEN, type Speaks } from "@/lib/speaks/index.ts";
import css from "./ShownIn.module.css";

/** The choice made under the first screen, small, wherever a call is quoted: it can be changed where its effect is seen. */
export function ShownIn({ speaks, setSpeaks, t }: { speaks: Speaks; setSpeaks(to: Speaks): void; t: Translate }) {
  return (
    <label className={css.shown}>
      <span>{t("hello.shown")}</span>
      <span className={css.pick}>
        <select value={speaks} onChange={(e) => { if (isSpeaks(e.target.value)) setSpeaks(e.target.value); }}>
          {SPEAKS.map((l) => <option key={l} value={l}>{SPOKEN[l][t.lang === "en" ? 0 : 1]}</option>)}
        </select>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.2 6 8.2l4-4" /></svg>
      </span>
    </label>
  );
}
