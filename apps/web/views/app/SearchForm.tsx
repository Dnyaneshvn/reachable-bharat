"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { TestPhone } from "./TestPhone.tsx";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import type { Limits } from "@/lib/app/limits.ts";
import type { SearchAccess } from "@/lib/app/use-access.ts";
import { keptInvite } from "@/lib/live/invites.ts";
import { hasShopPosition, publicText, startRealSearch, saveDraft, type Draft, type Preview, type PreviewShop } from "@/lib/live/real-search.ts";
import css from "./ShopRequest.module.css";

export function searchError(error: unknown, t: Translate) {
  if (error instanceof ApiProblem) {
    if (error.code === "shops_closed") return t("search.closed");
    if (error.code === "search_cap") return t("search.cap");
    if (error.code === "shops_unavailable") return t("unified.failed");
  }
  return t("req.err.offline");
}

/** Mounted only for the draft and invite that produced this list. */
export function SearchPreview({ draft, limits, access, preview, back, t }: {
  draft: Draft; limits: Limits; access: SearchAccess; preview: Preview; back(): void; t: Translate;
}) {
  const [testing, setTesting] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!testing) title.current?.focus(); }, [testing]);
  const ids = selectedIds(preview.shops, off);
  const ready = !busy && tick && ids.length > 0 && access.status === "active";
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    if (!access.token || access.token !== keptInvite()) return void access.refresh();
    setBusy(true);
    setError("");
    try {
      const { status_url } = await startRealSearch({ ...draft, consent: true, shop_ids: ids });
      saveDraft(draft, limits);
      location.assign(status_url);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiProblem && access.denied(e.code)) return;
      setError(e instanceof ApiProblem && e.code === "no_numbers" ? t("search.empty") : searchError(e, t));
    }
  };
  if (testing && access.invite) {
    return <TestPhone limits={limits} access={access} draft={draft} left={access.invite.left_today} close={() => setTesting(false)} t={t} />;
  }
  return <form className={css.form} onSubmit={submit} aria-label={t("unified.call")}>
    <p ref={title} tabIndex={-1} className={css.plain}>{t(preview.shops.length ? "search.how" : "search.empty")}</p>
    {preview.web === "cap" && <p className={css.small}>{t("unified.webCap")}</p>}
    {preview.web === "failed" && <p className={css.small}>{t("search.mapOnly")}</p>}
    <ShopChoices shops={preview.shops} off={off} setOff={setOff} busy={busy} t={t} />
    {!preview.shops.length && <Shopkeeper item={draft.item} t={t} />}
    {!!preview.shops.length && <label className={css.tick}>
      <input type="checkbox" disabled={busy} checked={tick} onChange={e => setTick(e.target.checked)} />
      <span>{t("access.consent")}</span>
    </label>}
    {error && <p className={css.problem} role="alert">{error}</p>}
    <div className={css.act}>
      {!!preview.shops.length && <Button type="submit" disabled={!ready}>{t(busy ? "req.sending" : "unified.call")}</Button>}
      <Button look="plain" disabled={busy} onClick={back}>{t("record.back")}</Button>
    </div>
    <button type="button" className={css.alternative} disabled={busy} onClick={() => setTesting(true)}>{t("self.open")}</button>
  </form>;
}

export function selectedIds(shops: PreviewShop[], off: Set<string>) {
  return shops.filter(shop => !off.has(shop.id)).map(shop => shop.id);
}

export function ShopChoices({ shops, off, setOff, busy, t }: {
  shops: PreviewShop[]; off: Set<string>; setOff(off: Set<string>): void; busy: boolean; t: Translate;
}) {
  return <>
    {shops.map(shop => <label key={shop.id} className={css.choice}>
      <input type="checkbox" disabled={busy} checked={!off.has(shop.id)} onChange={() => {
        const next = new Set(off);
        if (!next.delete(shop.id)) next.add(shop.id);
        setOff(next);
      }} />
      <span>{shop.name}
        {!hasShopPosition(shop) ? <small>{t("search.unlocated")}</small> : shop.road_km != null && <small>{t("km.about", { km: Number(shop.road_km.toFixed(1)) })}</small>}
        {shop.source === "web" && <small>{t("search.web")}{shop.source_domain && " · " + shop.source_domain}</small>}
      </span>
    </label>)}
  </>;
}

export function Shopkeeper({ item, t }: { item: string; t: Translate }) {
  return <a className={css.alternative} href={`/try?item=${encodeURIComponent(publicText(item))}`}>{t("search.try")}</a>;
}
