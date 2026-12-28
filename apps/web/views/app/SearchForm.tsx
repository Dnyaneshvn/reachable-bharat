"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { searchBody, startRealSearch } from "@/lib/live/real-search.ts";
import type { Asking } from "./ShopRequest.tsx";
import css from "./ShopRequest.module.css";

export function SearchForm({ asking, onClose, t }: { asking: Asking; onClose(): void; t: Translate }) {
  const [item, setItem] = useState(asking.item);
  const [budget, setBudget] = useState(String(asking.budget ?? ""));
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const body = searchBody(item, budget, tick, asking);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await startRealSearch(body);
      location.assign(result.status_url);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiProblem && e.said || t("req.err.offline"));
    }
  };
  return <form className={css.form} onSubmit={submit} aria-label={t("search.find")}>
    <p className={css.title}>{t("search.find")}</p>
    <p className={css.plain}>{t("search.intro")}</p>
    <label htmlFor="real-item">{t("req.item")}</label>
    <input id="real-item" maxLength={100} required value={item} onChange={e => setItem(e.target.value)} />
    <label htmlFor="real-budget">{t("req.budget")}</label>
    <input id="real-budget" inputMode="numeric" placeholder="₹" maxLength={8} value={budget} onChange={e => setBudget(e.target.value.replace(/\D/g, ""))} />
    <label className={css.tick}>
      <input type="checkbox" checked={tick} onChange={e => setTick(e.target.checked)} />
      <span>{t("access.consent")}</span>
    </label>
    {error && <p className={css.problem} role="alert">{error}</p>}
    <div className={css.act}>
      <Button type="submit" disabled={!body || busy}>{t(busy ? "req.sending" : "search.start")}</Button>
      <Button look="plain" disabled={busy} onClick={onClose}>{t("req.cancel")}</Button>
    </div>
  </form>;
}
