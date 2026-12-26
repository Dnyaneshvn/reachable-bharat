"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiProblem, readPhoto, type WhichOne } from "./api.ts";

/** Enough for the small print on a label (docs/API.md). */
const MOST_PX = 2000;

export type PhotoProblem = "type" | "big" | "label" | "limit" | "offline";
type Phase = "idle" | "reading" | "choosing" | "read";

/** The picture made smaller. Drawing it again also leaves out where and with what it was taken. */
async function shrink(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const by = Math.min(1, MOST_PX / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(picture.width * by), height: Math.round(picture.height * by) });
  const pen = canvas.getContext("2d")!;
  // JPEG has no see-through, and black behind a label's black print can't be read.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no picture"))), "image/jpeg", 0.88));
}

/** Shows the request instead of typing it: a photo of a label, a part or a list. */
export function usePhoto(lang: string, onText: (text: string) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState<PhotoProblem | null>(null);
  const [question, setQuestion] = useState<WhichOne | null>(null);
  /** The photo itself, small, from this page's memory. */
  const [thumb, setThumb] = useState<string | null>(null);
  const asked = useRef<AbortController | null>(null);
  const tell = useRef(onText);
  useEffect(() => { tell.current = onText; });
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);
  useEffect(() => () => asked.current?.abort(), []);

  const clear = useCallback((why: PhotoProblem | null = null) => {
    asked.current?.abort();
    asked.current = null;
    setPhase("idle");
    setQuestion(null);
    setThumb(null);
    setProblem(why);
  }, []);

  const read = useCallback(async (file: Blob) => {
    clear();
    const one = new AbortController();
    asked.current = one;
    let small: Blob;
    try {
      small = await shrink(file);
    } catch {
      return one.signal.aborted ? undefined : clear("type");
    }
    if (one.signal.aborted) return;
    setThumb(URL.createObjectURL(small));
    setPhase("reading");
    try {
      const { text, question } = await readPhoto(small, lang, one.signal);
      if (one.signal.aborted) return;
      setQuestion(question);
      setPhase(question ? "choosing" : "read");
      if (text) tell.current(text);
    } catch (error) {
      if (one.signal.aborted) return;
      const { kind, code } = error instanceof ApiProblem ? error : { kind: "offline", code: "" };
      clear(code === "no_label" ? "label" : code === "too_big" ? "big" : code === "wrong_type" ? "type" : kind === "busy" || kind === "cap" ? "limit" : "offline");
    }
  }, [clear, lang]);

  const choose = (label: string) => {
    setQuestion(null);
    setPhase("read");
    tell.current(label);
  };
  return { phase, problem, question, thumb, read, choose, clear };
}
export type Photo = ReturnType<typeof usePhoto>;
