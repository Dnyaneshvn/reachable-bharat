"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { accessBody, rememberAccess, requestAccess } from "@/lib/live/access.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import css from "../WaitlistView.module.css";

export interface Joined { saved: boolean; status_url: string; position?: number | undefined; place: string }

export function AccessForm({ t, onJoined }: { t: Translate; onJoined(joined: Joined): void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [place, setPlace] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const body = accessBody(name, email, note, consent, place);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body || busy) return;
    setBusy(true);
    setProblem("");
    try {
      const result = await requestAccess(body);
      onJoined({ saved: rememberAccess(result), status_url: result.status_url, position: result.position, place: place.trim() });
    } catch (error) {
      setProblem(error instanceof ApiProblem && error.said || t("req.err.offline"));
    } finally { setBusy(false); }
  }
  return (
    <form className={css.form} onSubmit={submit} aria-label={t("access.ask")}>
      <label className={css.full}>{t("req.email")} <span>{t("access.email")}</span>
        <input required type="email" autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      <label>{t("req.name")}
        <input required autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label>{t("wait.place")}
        <input autoComplete="address-level2" maxLength={80} value={place} onChange={e => setPlace(e.target.value)} />
      </label>
      <label className={css.full}>{t("access.note")}
        <input maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder={t("wait.example")} />
      </label>
      <label className={css.tick}>
        <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
        {t("wait.consent")}
      </label>
      {problem && <p role="alert" className={css.full}>{problem}</p>}
      <Button type="submit" disabled={!body || busy}>{t(busy ? "req.sending" : "access.ask")}</Button>
    </form>
  );
}
