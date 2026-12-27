import type { Translate } from "@/lib/i18n/index.ts";

export type Mode = "demo" | "real";

/** Demo · Real shops, on the same place and map. Demo is where a search can run. */
export function ModeSwitch({ mode, onMode, className, t }: { mode: Mode; onMode(next: Mode): void; className?: string | undefined; t: Translate }) {
  return (
    <div data-over-map className={className} role="group" aria-label={t("mode.label")}>
      <button type="button" aria-pressed={mode === "demo"} onClick={() => onMode("demo")}>{t("mode.demo")}</button>
      <button type="button" aria-pressed={mode === "real"} onClick={() => onMode("real")}>{t("mode.real")}</button>
    </div>
  );
}
