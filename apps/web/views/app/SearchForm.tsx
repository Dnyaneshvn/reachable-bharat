"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import { rupees, type Translate } from "@/lib/i18n/index.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { previewShops, publicText, searchBody, searchDraft, startRealSearch, type Preview } from "@/lib/live/real-search.ts";
import type { Asking } from "./ShopRequest.tsx";
import css from "./ShopRequest.module.css";

export type ShowPreview = (preview: Preview | null) => void;

export function SearchForm({ asking, onClose, onPreview, onLooking, t }: {
  asking: Asking; onClose(): void; onPreview?: ShowPreview | undefined; onLooking?: ((looking: boolean) => void) | undefined; t: Translate;
}) {
  const [item, setItem] = useState(asking.item);
  const [budget, setBudget] = useState(String(asking.budget ?? ""));
  const [off, setOff] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Changing the place or call language invalidates the list, while preserving the draft.
  const key = JSON.stringify([asking.place, asking.lang]);
  const [lookup, setLookup] = useState<{ key: string; result: Preview } | null>(null);
  const preview = lookup?.key === key ? lookup.result : null;
  useEffect(() => {
    setLookup(null);
    setTick(false);
    setOff(new Set());
    setError("");
  }, [key]);
  useEffect(() => {
    onPreview?.(preview);
    return () => onPreview?.(null);
  }, [preview, onPreview]);
  // The map sweeps while the shops are looked for.
  const looking = busy && !preview;
  useEffect(() => {
    onLooking?.(looking);
    return () => onLooking?.(false);
  }, [looking, onLooking]);
  const ids = preview?.shops.filter(shop => !off.has(shop.id)).map(shop => shop.id) ?? [];
  const draft = searchDraft(item, budget, asking);
  const ready = draft && !busy && (!preview || (tick && ids.length > 0));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !draft) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        setLookup({ key, result: await previewShops(draft) });
        setBusy(false);
        return;
      }
      const body = searchBody(item, budget, tick, asking);
      if (!body) return setBusy(false);
      const { status_url } = await startRealSearch({ ...body, shop_ids: ids });
      // A full load: the private key is in the fragment, and the page reads it as it opens.
      location.assign(status_url);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiProblem && e.code === "no_numbers") {
        setLookup({ key, result: { shops: [], web: "off" } });
      } else setError(e instanceof ApiProblem && publicText(e.said) || t("req.err.offline"));
    }
  };
  const back = () => {
    if (!preview) return onClose();
    setLookup(null);
    setTick(false);
    setOff(new Set());
    setError("");
  };
  return <form className={css.form} onSubmit={submit} aria-label={t("search.find")}>
    {!preview ? <>
      <p className={css.title}>{t("search.find")}</p>
      <p className={css.plain}>{t("search.intro")}</p>
      <label htmlFor="real-item">{t("req.item")}</label>
      <input id="real-item" disabled={busy} maxLength={100} required value={item} onChange={e => setItem(e.target.value)} />
      <label htmlFor="real-budget">{t("req.budget")}</label>
      <input id="real-budget" disabled={busy} inputMode="numeric" placeholder="₹" maxLength={8} value={budget} onChange={e => setBudget(e.target.value.replace(/\D/g, ""))} />
      {busy && <p role="status" className={css.small}>{t("search.looking", { place: asking.place.label })}</p>}
    </> : <>
      <h2 className={css.title}>{publicText(item)}{budget && " · " + rupees(Number(budget))}</h2>
      <p role="status" className={css.plain}>{t(preview.shops.length ? "search.how" : "search.empty")}</p>
      {(preview.web === "cap" || preview.web === "failed") && <p className={css.small}>{t("search.mapOnly")}</p>}
      {preview.shops.map(shop => <label key={shop.id} className={css.choice}>
        <input type="checkbox" disabled={busy} checked={!off.has(shop.id)} onChange={() => {
          const next = new Set(off);
          if (!next.delete(shop.id)) next.add(shop.id);
          setOff(next);
        }} />
        <span>{shop.name}
          <small>{shop.unlocated ? t("search.unlocated") : shop.road_km != null && t("km.about", { km: Number(shop.road_km.toFixed(1)) })}</small>
          {shop.source === "web" && <small>{t("search.web")}{shop.source_domain && " · " + shop.source_domain}</small>}
        </span>
      </label>)}
      {!!preview.shops.length && <label className={css.tick}>
        <input type="checkbox" disabled={busy} checked={tick} onChange={e => setTick(e.target.checked)} />
        <span>{t("access.consent")}</span>
      </label>}
    </>}
    {error && <p className={css.problem} role="alert">{error}</p>}
    <div className={css.act}>
      {preview?.shops.length !== 0 && <Button type="submit" disabled={!ready}>{t(!preview ? "search.see" : busy ? "req.sending" : "search.find")}</Button>}
      <Button look="plain" disabled={busy} onClick={back}>{t(preview ? "record.back" : "req.cancel")}</Button>
    </div>
  </form>;
}
