import { hasShopPosition, type PreviewShop, type RealSearch, type SearchCall } from "@/lib/live/real-search.ts";
import type { At } from "@/lib/map/towns.ts";
import { flat, markSeed, type SceneModel, type ShopView } from "./model.ts";

type ShopIdentity = Pick<ShopView, "id" | "seed" | "name">;
type CallVerdict = Pick<ShopView, "state" | "over">;

export interface OnlineShopView extends ShopIdentity, CallVerdict {
  domain?: string | null;
  status?: ReturnType<typeof onlineStatus>;
}

interface RealSceneModel extends SceneModel {
  online: OnlineShopView[];
}

function onlineListing(row: Pick<PreviewShop, "source_domain"> & { source?: PreviewShop["source"] }) {
  return row.source === "web" || (row.source == null && Boolean(row.source_domain));
}

export function previewModel(origin: At, shops: PreviewShop[]): RealSceneModel {
  const model: RealSceneModel = {
    origin: flat(origin), active: null, speaking: null, target: null, threads: [], shops: [], online: [],
  };
  for (const shop of shops) {
    const identity = { id: shop.id, seed: markSeed("real", shop.id), name: shop.name };
    if (hasShopPosition(shop)) {
      model.shops.push({ ...identity, ...flat(shop), preview: true, state: "unreached", approx: !!shop.approx });
    } else if (onlineListing(shop)) {
      model.online.push({ ...identity, domain: shop.source_domain ?? null, state: "unreached" });
    }
  }
  return model;
}

export function verdict(call: SearchCall, budget: number | null): CallVerdict {
  if (call.status === "connected" || (call.status === "calling" && call.reached)) return { state: "connected" };
  if (call.status === "calling") return { state: "dialing" };
  if (!call.reached || call.status === "failed") return { state: "unknown" };
  if (call.has_item !== "yes" || budget == null) return { state: call.has_item };
  if (call.price_inr == null) return { state: "unknown" };
  return call.price_inr > budget ? { state: "no", over: true } : { state: "yes" };
}

function onlineStatus(call: SearchCall, result: CallVerdict) {
  if (result.state === "dialing") return "status.ringing";
  if (result.state === "connected") return "status.connected";
  if (result.over) return "verdict.over";
  if (!call.reached || call.status === "failed") return "rs.noanswer";
  if (result.state === "unknown" && call.has_item === "yes") return "verdict.unpriced";
  return result.state === "yes" ? "outcome.yes" : result.state === "no" ? "outcome.no" : "outcome.unknown";
}

/** Without an origin, older runs have only a result panel. */
export function realModel(search: RealSearch): RealSceneModel | null {
  if (!search.origin || !hasShopPosition(search.origin)) return null;
  const model = previewModel(search.origin, []);
  const sources = new Map<string, string>();
  const reached: string[] = [];
  for (const call of search.calls) {
    // A null preview id denotes a referral. Only one prior answered call makes a missing parent unambiguous.
    const parent = call.referred_from ?? (call.shop_id === null && reached.length === 1 ? reached[0] : null);
    if (call.reached) reached.push(call.request_id);

    const id = call.request_id;
    const identity = { id, seed: markSeed("real", call.shop_id ?? id), name: call.shop };
    const result = verdict(call, search.budget_inr);
    if (!hasShopPosition(call)) {
      if (onlineListing(call)) {
        model.online.push({ ...identity, ...result, domain: call.source_domain ?? null, status: onlineStatus(call, result) });
      }
      continue;
    }

    const approx = !!call.approx;
    model.shops.push({ ...identity, ...flat(call), approx, ...result });
    const from = parent && sources.get(parent);
    if (from) model.threads.push({ id: "r-" + id, kind: "referral", from, to: id, ...result, status: null, approx });
    const live = result.state === "dialing" || result.state === "connected";
    if (live) model.active = id;
    // A self call starts and ends at the buyer. There is no route to draw.
    if (!search.own_phone) model.threads.push({ id: "c-" + id, kind: "call", from: null, to: id, ...result,
      status: result.state === "dialing" ? "dialing" : live || call.reached ? "connected" : "failed", approx });
    sources.set(id, id);
    if (call.shop_id) sources.set(call.shop_id, id);
  }
  for (const [i, row] of search.skipped.entries()) {
    const identity = { id: "skip-" + i, seed: markSeed("real", row.shop_id ?? row.shop), name: row.shop };
    if (hasShopPosition(row)) {
      model.shops.push({ ...identity, ...flat(row), approx: !!row.approx, state: "unreached" });
    } else if (onlineListing(row)) {
      model.online.push({ ...identity, domain: row.source_domain ?? null, state: "unreached" });
    }
  }
  return model;
}
