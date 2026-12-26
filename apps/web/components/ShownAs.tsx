"use client";

import { useId } from "react";
import { SHOWN, type ShownChoice } from "@/lib/app/shown.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import css from "./ShownAs.module.css";

/** Original, English, or both: the lines of the calls, wherever they are shown. */
export function ShownAs({ shown, t }: { shown: ShownChoice; t: Translate }) {
  const name = useId();
  return (
    <fieldset className={css.choice}>
      <legend className="sr-only">{t("shown.label")}</legend>
      {SHOWN.map((as) => (
        <label key={as}>
          <input type="radio" name={name} value={as} checked={as === shown.as} onChange={() => shown.choose(as)} />
          {t(`shown.${as}`)}
        </label>
      ))}
    </fieldset>
  );
}
