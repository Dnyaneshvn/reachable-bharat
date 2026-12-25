import { LANG_NAME, UI_LANGS, type Translate, type UiLang } from "@/lib/i18n/index.ts";
import css from "./LangSwitch.module.css";

export function LangSwitch({ setLang, t }: { setLang(lang: UiLang): void; t: Translate }) {
  return (
    <div role="group" aria-label={t("nav.language")} className={css.switch}>
      {UI_LANGS.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={l === t.lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>
      ))}
    </div>
  );
}
