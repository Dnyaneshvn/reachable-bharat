"use client";

import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from "react";
import css from "./Growing.module.css";

type Props = Omit<ComponentProps<"textarea">, "className" | "rows" | "onChange" | "onKeyDown"> & { value: string; onValue(text: string): void };

/** One line to write on, as tall as what is in it: words that were heard or read have to be seen whole before they are sent. */
export function Growing({ ref, value, onValue, ...rest }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => field.current!);
  useLayoutEffect(() => {
    const el = field.current!;
    const fit = () => { el.style.height = ""; el.style.height = `${el.scrollHeight}px`; };
    fit();
    void document.fonts.ready.then(fit);
    // Its width changes with the page, and when a photo stands beside it. Its own height is none of this one's business.
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);
  return (
    <textarea
      {...rest} ref={field} rows={1} className={css.field} value={value} onChange={(e) => onValue(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
    />
  );
}
