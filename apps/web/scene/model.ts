/** What the town shows, folded from the run. Pure: the same state always gives the same picture. */
import { shopState, type CallStatus, type RunState, type ShopState, type Speaker } from "@reachable/run";
import { overLimit } from "@/lib/run/outcome.ts";
import { project } from "@/lib/map/project.ts";
import { isApprox } from "@/lib/run/flags.ts";

export interface ShopView {
  id: string;
  /** What the mark is drawn from. */
  seed: string;
  name: string;
  x: number;
  z: number;
  state: ShopState;
  preview?: boolean;
  /** It has it, but over the buyer's limit: drawn apart, never green. */
  over?: boolean;
  /** Only roughly known, so it must not look like an exact spot. */
  approx: boolean;
  /** Not known at all: a light on the orbit round the town, never on a street. `web` is the site it was found on. */
  ring?: boolean;
  web?: string | null;
}

export interface ThreadView {
  id: string;
  kind: "call" | "referral";
  /** A shop's lead id, or null for the buyer. */
  from: string | null;
  to: string;
  state: ShopState;
  status: CallStatus | null;
  /** To a shop over the buyer's limit. */
  over?: boolean;
  /** It ends somewhere near the shop, not at it. */
  approx: boolean;
}

export interface SceneModel {
  origin: { x: number; z: number };
  /** Where the search asks to go, while it asks. */
  target: { x: number; z: number } | null;
  shops: ShopView[];
  threads: ThreadView[];
  active: string | null;
  speaking: Speaker | null;
  /** The orbit the unlocated shops sit on, in scene units round the origin. */
  orbit?: number | null;
}

export const flat = (p: { lat: number; lng: number }) => {
  const [x, y] = project(p.lng, p.lat);
  return { x, z: -y };
};

/** Shop ids are only unique inside a run, so the run is part of the seed. */
export const markSeed = (run: string, shopId: string) => `${run}/${shopId}`;

export function sceneModel(state: RunState, speaking: Speaker | null): SceneModel {
  const run = state.started?.run ?? "";
  const shops = state.leads.map((lead): ShopView => {
    const over = overLimit(state, lead) && shopState(state, lead.lead_id) === "yes";
    return {
      id: lead.lead_id,
      seed: markSeed(run, lead.shop.id),
      name: lead.shop.name,
      ...flat(lead.shop.place),
      // Green is the way to go, so a shop over the buyer's limit is not counted as found. It keeps its own look.
      state: over ? "no" : shopState(state, lead.lead_id),
      ...(over && { over }),
      approx: isApprox(lead.shop.place),
    };
  });
  const at = new Map(shops.map((s) => [s.id, s]));
  const threads: ThreadView[] = [];
  for (const lead of state.leads) {
    if (lead.referred_by && at.has(lead.referred_by)) {
      threads.push({ id: `r-${lead.lead_id}`, kind: "referral", from: lead.referred_by, to: lead.lead_id, state: at.get(lead.lead_id)!.state, status: null, approx: at.get(lead.lead_id)!.approx });
    }
  }
  // One thread per shop, for its latest call.
  const latest = new Map(state.calls.map((c) => [c.lead_id, c]));
  for (const [leadId, call] of latest) {
    const shop = at.get(leadId);
    if (shop) threads.push({ id: `c-${leadId}`, kind: "call", from: null, to: leadId, state: shop.state, status: call.status, ...(shop.over && { over: true }), approx: shop.approx });
  }
  const asked = state.proposals.at(-1);
  const to = asked?.accepted === null ? asked.to_area : undefined;
  const active = shops.find((s) => s.state === "dialing" || s.state === "connected")?.id ?? null;
  return { origin: flat(state.started?.origin ?? { lat: 17.9908, lng: 74.4299 }), target: to ? flat(to) : null, shops, threads, active, speaking };
}
