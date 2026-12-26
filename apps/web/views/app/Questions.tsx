"use client";

import type { QuestionState } from "@reachable/run";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Limits } from "@/lib/app/limits.ts";
import { sentence } from "@/lib/app/questions.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import css from "./Questions.module.css";

/** Longer than any size or model, shorter than a story. */
const MAX_OWN = 80;

export interface Asking {
  all: readonly QuestionState[];
  /** What the buyer typed, and the limits they set before. */
  text: string;
  limits: Limits;
  lang: string | undefined;
  /** Tapped, and on its way. `text: null`: "search anyway". */
  reply: { id: string; text: string | null } | null;
  say(id: string, answer: { option_id: string; text: string } | { text: string } | null): void;
}

/**
 * The backend's questions as lines of the notebook: an answered one folds to its answer, which settles into the sentence at the
 * top. One that was skipped leaves no line: there is nothing to read back.
 */
export function Questions({ asking, t }: { asking: Asking; t: Translate }) {
  const { all, text, limits, lang, reply, say } = asking;
  const parts = sentence(limits, all, t);
  const open = all.findLast((q) => q.reply === null) ?? null;
  return (
    <div className={css.page}>
      <header className={css.top}>
        <i className={css.you} aria-hidden="true" />
        <h1>{text}</h1>
        <p className={css.sentence} role="status" aria-label={t("app.q.settled")}>
          {parts.map((p, i) => <span key={p.key}><b key={p.words} data-new={p.from ? "" : undefined}>{p.words}</b>{i < parts.length - 1 && <i aria-hidden="true">·</i>}</span>)}
        </p>
      </header>
      <ol className={css.list}>
        {all.filter((q) => q === open || q.reply?.answer).map((q, i) => (
          <li key={q.question_id} data-open={q === open || undefined}>
            <span className={css.n} aria-hidden="true">{i + 1}</span>
            {q === open ? <Open q={q} reply={reply?.id === q.question_id ? reply : null} say={say} lang={lang} t={t} />
              : <p className={css.done} lang={lang}><span>{q.text}</span> <b>{q.reply?.answer}</b></p>}
          </li>
        ))}
        {/* Between two questions, and before the plan. */}
        {!open && <li className={css.wait}><p>{t("app.q.skipping")}</p></li>}
      </ol>
      {open && (
        <p className={css.skip}>
          <button type="button" disabled={reply !== null} onClick={() => say(open.question_id, null)}>{t(reply?.text === null ? "app.q.skipping" : "app.q.skip")}</button>
        </p>
      )}
    </div>
  );
}

function Open({ q, reply, say, lang, t }: { q: QuestionState; reply: Asking["reply"]; say: Asking["say"]; lang: string | undefined; t: Translate }) {
  const [own, setOwn] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  // Each new question is what the page is about now.
  useEffect(() => { title.current?.focus({ preventScroll: true }); title.current?.parentElement?.scrollIntoView({ block: "nearest" }); }, []);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (own.trim()) say(q.question_id, { text: own.trim() });
  };
  const sent = reply !== null;
  return (
    <form className={css.open} onSubmit={send}>
      <h2 ref={title} id={`ask-${q.question_id}`} tabIndex={-1} data-focus="" lang={lang}>{q.text}</h2>
      <ul aria-labelledby={`ask-${q.question_id}`} lang={lang}>
        {q.options.map((o) => (
          <li key={o.id}>
            <button type="button" disabled={sent} data-sent={reply?.text === o.label || undefined} onClick={() => say(q.question_id, { option_id: o.id, text: o.label })}>{o.label}</button>
          </li>
        ))}
      </ul>
      <p className={css.own}>
        <input type="text" autoComplete="off" enterKeyHint="send" maxLength={MAX_OWN} disabled={sent} aria-label={`${q.text} ${t("app.q.own")}`} placeholder={t("app.q.own")} value={own} onChange={(e) => setOwn(e.target.value)} />
        {own.trim() && <button type="submit" disabled={sent}>{t("app.price.set")}</button>}
      </p>
    </form>
  );
}
