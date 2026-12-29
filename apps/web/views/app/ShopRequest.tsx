"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import { problemOf, requestBody, whyWaiting, type Context, type Form, type Problem } from "@/lib/app/request.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import type { SearchAccess } from "@/lib/app/use-access.ts";
import { keptInvite, type Invite } from "@/lib/live/invites.ts";
import { askForCall, type Sent } from "@/lib/live/requests.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import css from "./ShopRequest.module.css";

/** What the search box already says, carried into the request. */
export interface Asking { item: string; budget: number | null; place: Context["place"]; lang: string; invite?: Invite | null; access?: SearchAccess | undefined }

/**
 * "Ask this shop": a short form under the shop's line. Nothing is sent without the tick, and the shop's number is never
 * here: the backend looks it up.
 */
export function ShopRequest({ shop, osmId, asking, onClose, t }: { shop: string; osmId: string; asking: Asking; onClose(): void; t: Translate }) {
  const id = useId();
  const [form, setForm] = useState<Form>({ name: "", email: "", item: asking.item, budget: asking.budget ? String(asking.budget) : "", tick: false });
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const set = (part: Partial<Form>) => { setForm((f) => ({ ...f, ...part })); setProblem(null); };
  const details = asking.access ? { ...form, item: asking.item, budget: String(asking.budget ?? "") } : form;
  const body = requestBody(details, { shop_osm_id: osmId, place: asking.place, lang: asking.lang }, !!asking.invite);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body) return setProblem(form.tick ? null : "no_consent");
    if (asking.access && asking.access.token !== keptInvite()) return void asking.access.refresh();
    setSending(true);
    try {
      const result = await askForCall(body);
      setSent(result);
      if (result.status === "calling" || result.status === "failed") location.assign(result.status_url);
    } catch (error) {
      if (error instanceof ApiProblem && asking.access?.denied(error.code)) return;
      setProblem(error instanceof ApiProblem ? problemOf(error.code || (error.kind === "cap" ? "daily_cap" : "")) : "offline");
    } finally {
      setSending(false);
    }
  };

  if (sent) return <SentNote sent={sent} t={t} />;
  return (
    <form className={css.form} onSubmit={send} aria-label={t("req.title", { shop })} noValidate>
      <p className={css.title}>{t("req.title", { shop })}</p>
      <label htmlFor={`${id}-name`}>{t("req.name")}</label>
      <input id={`${id}-name`} autoComplete="name" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      {!asking.invite && <>
        <label htmlFor={`${id}-email`}>{t("req.email")}</label>
        <input id={`${id}-email`} type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(e) => set({ email: e.target.value })} aria-describedby={`${id}-why`} />
        <p id={`${id}-why`} className={css.small}>{t("req.email.why")}</p>
      </>}
      {!asking.access && <>
        <label htmlFor={`${id}-item`}>{t("req.item")}</label>
        <input id={`${id}-item`} maxLength={100} value={form.item} onChange={(e) => set({ item: e.target.value })} />
        <label htmlFor={`${id}-budget`}>{t("req.budget")}</label>
        <input id={`${id}-budget`} inputMode="numeric" maxLength={9} value={form.budget} onChange={(e) => set({ budget: e.target.value.replace(/[^\d]/g, "") })} placeholder="₹" />
      </>}
      <label className={css.tick}>
        <input type="checkbox" checked={form.tick} onChange={(e) => set({ tick: e.target.checked })} />
        <span>{t("req.consent")}</span>
      </label>
      {problem && <p role="alert" className={css.problem}>{t(`req.err.${problem}`)}</p>}
      <div className={css.act}>
        <Button type="submit" disabled={!body || sending}>{t(sending ? "req.sending" : asking.invite?.left_today ? "invite.call" : "req.send")}</Button>
        <Button look="plain" onClick={onClose}>{t("req.cancel")}</Button>
      </div>
    </form>
  );
}

/** Sent: the one link back to it, shown this once. And plainly, whether this shop can be called at all yet. */
export function SentNote({ sent, t }: { sent: Pick<Sent, "message" | "status_url">; t: Translate }) {
  const why = whyWaiting(sent.message);
  return (
    <div className={css.sent} role="status">
      <p className={css.title}>{why ? t("req.sent") : sent.message}</p>
      {why && why !== "req.why.owner" && <p className={css.plain}>{t(why)}</p>}
      <StatusLink url={sent.status_url} t={t} />
    </div>
  );
}

/** A status link with Copy: the only way back to a request, so it is shown whole. */
export function StatusLink({ url, t, hint }: { url: string; t: Translate; hint?: string }) {
  const [copied, setCopied] = useState(false);
  const link = typeof location === "undefined" ? url : new URL(url, location.origin).href;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* the link is there to select */ }
  };
  return (
    <>
      <p className={css.small}>{hint ?? t("req.link")}</p>
      <div className={css.link}>
        <a href={url}>{link}</a>
        <button type="button" onClick={() => void copy()}>{t(copied ? "req.copied" : "req.copy")}</button>
      </div>
    </>
  );
}
