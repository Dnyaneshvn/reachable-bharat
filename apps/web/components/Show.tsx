"use client";

import { useRef, useState, type DragEvent } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import { usePhoto } from "@/lib/live/use-photo.ts";
import css from "./Show.module.css";

/** The camera of a request field: a photo of the label, instead of its words. */
export function useShow(lang: string, onText: (text: string) => void, t: Translate) {
  const photo = usePhoto(lang, onText);
  const [over, setOver] = useState(false);
  const { phase, problem, read } = photo;
  const picture = (e: DragEvent) => [...e.dataTransfer.items].some((i) => i.kind === "file");
  const drop = {
    onDragOver: (e: DragEvent) => { if (picture(e)) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e: DragEvent) => {
      const file = e.dataTransfer.files[0];
      setOver(false);
      if (!file) return;
      e.preventDefault();
      void read(file);
    },
  };
  // How long Sarvam keeps it is said before a photo is taken, and stays while there is one.
  const note = over ? t("show.drop") : problem ? t(`show.${problem}`) : phase === "reading" || phase === "read" ? t(`show.${phase}`) : t("show.note");
  return { ...photo, over, drop, note, busy: phase === "reading", quiet: !over && !problem && (phase === "idle" || phase === "choosing") };
}
export type Show = ReturnType<typeof useShow>;

/** A drawn camera. On a phone it opens the camera, elsewhere the files. */
export function Camera({ show, disabled = false, t }: { show: Show; disabled?: boolean; t: Translate }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={css.mark} disabled={disabled || show.busy} aria-label={t("show.start")} onClick={() => file.current?.click()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 7.5h5l1.5-3h6l1.5 3h5v12h-19zM12 9.5a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5z" /></svg>
      </button>
      <input
        ref={file} type="file" accept="image/*" capture="environment" hidden data-photo=""
        onChange={(e) => { const [one] = e.target.files ?? []; e.target.value = ""; if (one) void show.read(one); }}
      />
    </>
  );
}

/** The photo at the head of the field, its edge drawn round while it is read. */
export function Thumb({ show, t }: { show: Show; t: Translate }) {
  if (!show.thumb) return null;
  return (
    <span className={css.thumb} data-reading={show.busy || undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- it is in this page's memory, there is nothing to optimise */}
      <img src={show.thumb} alt={t("show.photo")} />
      <svg viewBox="0 0 44 44" aria-hidden="true"><rect x="1" y="1" width="42" height="42" pathLength="1" /></svg>
    </span>
  );
}

/** Several things were on it: which one? */
export function Which({ show, t }: { show: Show; t: Translate }) {
  const { question } = show;
  if (!question) return null;
  return (
    <div className={css.which} role="group" aria-label={question.text}>
      <p role="status">{question.text}</p>
      <ul aria-label={t("show.found")}>
        {question.options.map((o) => <li key={o.id}><button type="button" onClick={() => show.choose(o.label)}>{o.label}</button></li>)}
      </ul>
    </div>
  );
}
