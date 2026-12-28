"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { accessBody, requestAccess } from "@/lib/live/access.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { StatusLink } from "./ShopRequest.tsx";
import css from "./ShopRequest.module.css";

export function AccessForm({ t, onClose }: { t: Translate; onClose(): void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [url, setUrl] = useState("");
  const body = accessBody(name, email, note, consent);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body || busy) return;
    setBusy(true);
    setProblem("");
    try {
      setUrl((await requestAccess(body)).status_url);
    } catch (error) {
      setProblem(error instanceof ApiProblem && error.said || t("req.err.offline"));
    } finally { setBusy(false); }
  }
  if (url) return <div role="status" className={css.sent}>
    <p className={css.title}>{t("access.sent")}</p>
    <StatusLink url={url} t={t} hint={t("access.keep")} />
  </div>;
  return (
    <form className={css.form} onSubmit={submit} aria-label={t("access.ask")}>
      <p className={css.title}>{t("access.ask")}</p>
      <label htmlFor="access-name">{t("req.name")}</label>
      <input id="access-name" required autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
      <label htmlFor="access-email">{t("req.email")}</label>
      <input id="access-email" required type="email" autoComplete="email" aria-describedby="access-why" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
      <p id="access-why" className={css.small}>{t("access.email")}</p>
      <label htmlFor="access-note">{t("access.note")}</label>
      <textarea id="access-note" rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)} />
      <label className={css.tick}>
        <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
        <span>{t("access.consent")}</span>
      </label>
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <div className={css.act}>
        <Button type="submit" disabled={!body || busy}>{t(busy ? "req.sending" : "req.send")}</Button>
        <Button look="plain" disabled={busy} onClick={onClose}>{t("req.cancel")}</Button>
      </div>
    </form>
  );
}
