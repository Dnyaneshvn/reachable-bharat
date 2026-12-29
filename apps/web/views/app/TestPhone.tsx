"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { MessageKey, Translate } from "@/lib/i18n/index.ts";
import type { Limits } from "@/lib/app/limits.ts";
import type { SearchAccess } from "@/lib/app/use-access.ts";
import { keptInvite } from "@/lib/live/invites.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { publicText, saveDraft, startSelf, type Draft } from "@/lib/live/real-search.ts";
import css from "./ShopRequest.module.css";

export function testNumber(value: string, own: boolean, consent: boolean) {
  // As the server reads it (`normalise_phone`): +91 or a leading 0 around ten digits, not starting 0 or 1.
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return own && consent && /^[2-9]\d{9}$/.test(digits) ? digits : null;
}

export function phoneError(code: string): MessageKey {
  switch (code) {
    case "invalid_number": return "self.invalid";
    case "other_number": return "self.other";
    case "self_cap": return "self.cap";
    case "invite_cap": return "search.day";
    case "shops_closed": return "search.closed";
    default: return "req.err.offline";
  }
}

export function TestPhone({ draft, left, limits, access, close, t }: {
  draft: Draft; left: number; limits?: Limits; access?: SearchAccess; close(): void; t: Translate;
}) {
  const [value, setValue] = useState("");
  const [own, setOwn] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const phone = testNumber(value, own, consent);
  const disabled = busy || left <= 0;
  const problem = left <= 0 ? "search.day" : error;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!phone || disabled) return;
    if (access && access.token !== keptInvite()) return void access.refresh();
    setBusy(true);
    setError(null);
    try {
      const { status_url } = await startSelf({ ...draft, phone, consent: true, own_number: true });
      setValue("");
      saveDraft(draft, limits);
      location.assign(status_url);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiProblem && access?.denied(e.code)) return;
      setError(phoneError(e instanceof ApiProblem ? e.code : ""));
    }
  };
  return <form className={css.form} onSubmit={submit} aria-label={t("self.title")}>
    <h2 className={css.title}>{t("self.title")}</h2>
    <p className={css.plain}>{t("self.explain", { item: publicText(draft.item), place: draft.place.label })}</p>
    <label htmlFor="own-mobile">{t("self.mobile")}</label>
    <input id="own-mobile" type="tel" inputMode="numeric" autoComplete="tel" placeholder="98XXXXXXXX"
      autoFocus required disabled={disabled} value={value} onChange={e => setValue(e.target.value)} />
    <label className={css.tick}>
      <input required type="checkbox" disabled={disabled} checked={own} onChange={e => setOwn(e.target.checked)} />
      <span>{t("self.own")}</span>
    </label>
    <label className={css.tick}>
      <input required type="checkbox" disabled={disabled} checked={consent} onChange={e => setConsent(e.target.checked)} />
      <span>{t("self.recordingConsent")}</span>
    </label>
    {problem && <p className={css.problem} role="alert">{t(problem)}</p>}
    <div className={css.act}>
      <Button type="submit" disabled={disabled || !phone}>{t(busy ? "req.sending" : "self.call")}</Button>
      <Button look="plain" disabled={busy} onClick={close}>{t("req.cancel")}</Button>
    </div>
  </form>;
}
