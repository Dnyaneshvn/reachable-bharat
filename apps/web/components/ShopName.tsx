import type { UiLang } from "@/lib/i18n/index.ts";
import css from "./ShopName.module.css";

/** A shop's name as it is on its own board, with the Latin spelling under it for English readers. */
export function ShopName({ shop, lang }: { shop: { name: string; name_local?: string }; lang: UiLang }) {
  if (!shop.name_local) return shop.name;
  return <>{shop.name_local}{lang === "en" && <small className={css.latin} lang="en">{shop.name}</small>}</>;
}
