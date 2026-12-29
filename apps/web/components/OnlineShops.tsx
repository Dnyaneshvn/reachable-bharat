"use client";

import { useEffect, useId, useRef } from "react";
import type { Translate } from "@/lib/i18n/index.ts";
import type { OnlineShopView } from "@/scene/real.ts";
import { Mark } from "./Mark.tsx";
import css from "./OnlineShops.module.css";

function isLive(shop: OnlineShopView) {
  return shop.state === "dialing" || shop.state === "connected";
}

export function OnlineShops({ shops, t }: { shops: OnlineShopView[]; t: Translate }) {
  const heading = useId();
  const list = useRef<HTMLUListElement>(null);
  const liveRow = useRef<HTMLLIElement>(null);
  const active = shops.find(isLive)?.id;
  useEffect(() => {
    if (!list.current || !liveRow.current) return;
    const clip = list.current.getBoundingClientRect();
    const row = liveRow.current.getBoundingClientRect();
    // Bring the call into view without moving the map or the review panel.
    if (row.top < clip.top) list.current.scrollTop += row.top - clip.top;
    else if (row.bottom > clip.bottom) list.current.scrollTop += row.bottom - clip.bottom;
  }, [active]);

  if (!shops.length) return null;
  return <section className={css.widget} aria-labelledby={heading} data-over-map>
    <h2 id={heading}>{t("map.web")}</h2>
    <ul ref={list} className={css.list} tabIndex={0}>
      {shops.map(shop => {
        const live = isLive(shop);
        const look = shop.state === "yes" || shop.state === "no" || shop.state === "unknown" ? shop.state : "live";
        return <li key={shop.id} ref={shop.id === active ? liveRow : undefined} className={css.card}
          data-state={shop.state} data-live={live || undefined} data-over={shop.over || undefined}>
          <Mark seed={shop.seed} look={look} small className={css.mark} />
          <div className={css.words}>
            <p className={css.name}>{shop.name}</p>
            {shop.domain && <p className={css.domain}><bdi>{shop.domain}</bdi></p>}
            <p>{t("map.unlocated")}</p>
            {shop.status && <p className={css.status}>{t(shop.status)}</p>}
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
