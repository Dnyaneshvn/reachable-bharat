import type { CSSProperties, ReactNode } from "react";
import css from "./Heard.module.css";

/** Something said on a call. Its words arrive one by one, and again when the language changes. */
export function Heard({ text, lang, className, under, latin }: {
  text: string; lang: string; className?: string | undefined;
  /** Its English. */
  under?: ReactNode;
  /** A class for the English words in it. */
  latin?: string | undefined;
}) {
  return (
    <div className={css.heard}>
      <p key={lang} lang={lang} className={className}>
        {text.split(/(\s+)/).map((word, i) => (/^\s*$/.test(word) ? word : <span key={i} style={{ "--n": i / 2 } as CSSProperties}>{latin ? word.split(/([A-Za-z]+)/).map((part, k) => (k % 2 ? <span key={k} className={latin}>{part}</span> : part)) : word}</span>))}
      </p>
      {under}
    </div>
  );
}
