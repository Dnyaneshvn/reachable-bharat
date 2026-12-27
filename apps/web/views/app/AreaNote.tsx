import type { Translate } from "@/lib/i18n/index.ts";
import type { useArea } from "@/lib/app/use-place.ts";
import type { Mode } from "./Mode.tsx";
import css from "./AreaNote.module.css";

/** Why Find it can't be pressed yet, for the button's description. */
export const AREA_NOTE = "area-note";

/** The line under a place chosen anywhere: its area coming, failed, or what is in it. `inside`: in the Real shops column, which has its own margins. */
export function AreaNote({ around, mode, place, t, inside }: { around: ReturnType<typeof useArea>; mode: Mode; place: string; t: Translate; inside?: boolean }) {
  const look = inside ? `${css.area} ${css.inside}` : css.area;
  if (around.status === "loading") return <p id={AREA_NOTE} className={look} role="status">{t("area.loading")}</p>;
  if (around.status === "failed") {
    // "Try again" is a word in the sentence, and the button: a limit reached says the same, since trying later is the way.
    const [before, after] = t("area.failed", { again: "\u0000" }).split("\u0000");
    return <p id={AREA_NOTE} className={look} role="alert">{before}<button type="button" onClick={around.again}>{t("area.again")}</button>{after}</p>;
  }
  if (around.status !== "ready") return null;
  const { area } = around;
  return (
    <p className={look} role="status">
      {mode === "demo" && t("area.demo", { n: area.demo.length, place })}
      {!area.map && <>{mode === "demo" && " "}{t("area.nostreets")}</>}
    </p>
  );
}
