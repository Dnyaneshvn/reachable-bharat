"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/Button.tsx";
import { Growing } from "@/components/Growing.tsx";
import { Mark } from "@/components/Mark.tsx";
import { Camera, Thumb, useShow, Which } from "@/components/Show.tsx";
import { Mic, TimeLine, useSpeak } from "@/components/Speak.tsx";
import { MAX_DEMO_BUDGET, type Limits as Values } from "@/lib/app/limits.ts";
import { messages, rupees, shopName, townName, type MessageKey, type Translate } from "@/lib/i18n/index.ts";
import { round, type RealShop } from "@/lib/app/places.ts";
import type { Town } from "@/lib/app/towns.ts";
import { ApiProblem, HAS_API, type Source } from "@/lib/live/api.ts";
import type { SearchProblem } from "@/lib/live/use-search.ts";
import { match } from "@/lib/run/match.ts";
import { listed } from "@/lib/run/listed.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import css from "./Ask.module.css";
import { Limits } from "./Limits.tsx";
import type { SearchAccess } from "@/lib/app/use-access.ts";
import { keptInvite } from "@/lib/live/invites.ts";
import { previewShops, searchDraft, type Preview } from "@/lib/live/real-search.ts";
import { SearchPreview, searchError } from "./SearchForm.tsx";
import { ShopRequest, type Asking } from "./ShopRequest.tsx";

/** What the buyer wants, as they left it. */
/** `speaks`: the language the shops are called in, two letters. */
export interface Wanted { text: string; limits: Values; speaks: string; source?: Source }

/** Longer than a title, shorter than the 1,000 characters the API takes. */
const MAX_TEXT = 300;
// Marathi first: the town speaks it.
const SPOKEN = ["mr", "hi", "en"];
/** A place's own language first, then the two everybody can be called in. */
export const spokenAt = (town: Town) => (town.place ? [...new Set([town.lang.slice(0, 2), "hi", "en"])] : SPOKEN);
const PLAYS = { net: "phaltan-net-found", walker: "phaltan-widen", geyser: "phaltan-declined" } as const;

interface Props {
  wanted: Wanted;
  onChange(next: Wanted): void;
  onFind(): void;
  problem: SearchProblem | { kind: "recording" } | null;
  recordings: RecordingInfo[];
  /** Where the search starts: chosen at the top of the page. */
  town: Town;
  /** There is more than one to choose from. */
  choice: boolean;
  onWatch(id: string): void;
  /** Invited buyers can preview a search or ask a single shop. */
  access?: SearchAccess;
  fallback?: "invite_cap" | "daily_cap" | null;
  placed?: boolean;
  real?: { onPreview(preview: Preview | null): void; onLooking(looking: boolean): void; placed: boolean; shops: RealShop[] | null | undefined } | undefined;
  /** A place chosen anywhere whose area isn't in: its shops don't exist yet, so the search can't start. `note`: the id
   * of the line that says why. */
  waiting?: { note: string } | undefined;
  where?: ReactNode;
  status?: ReactNode;
  t: Translate;
}

/** The first page: the question, its limits, and the language the shops are called in. */
export function Ask({ wanted, onChange, onFind, problem, recordings, town, choice, onWatch, real, waiting, where, access, fallback, placed = true, status, t }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(false);
  const instead = useRef<HTMLDivElement>(null);
  useEffect(() => { if (problem) instead.current?.scrollIntoView({ block: "nearest" }); }, [problem]);
  const wish = match(wanted.text);
  // A town in the words is only heard, not followed: `match` says Phaltan when there is none.
  const own = [town.name, town.from].some((n) => [n, townName(n, "mr"), townName(n, "hi")].some((w) => wish.unknown?.toLowerCase().includes(w.toLowerCase())));
  const elsewhere = wish.unknown ? (own ? null : wish.unknown) : wish.town !== "phaltan" && wish.town !== town.id ? townName("Baramati", t.lang) : null;
  /** The words of a recording or a photo, put where they can be corrected. Nothing is searched for yet. */
  const fill = (source: Source) => (text: string) => {
    setEmpty(false);
    onChange({ ...wanted, text: text.slice(0, MAX_TEXT), source });
    // On a phone the focus would bring the keyboard up over the words.
    if (matchMedia("(hover: hover)").matches) field.current?.focus();
  };
  const speak = useSpeak(fill("voice"), t);
  const show = useShow(t.lang, fill("photo"), t);
  const busy = speak.busy || show.busy;
  const type = (text: string) => {
    setEmpty(false);
    if (speak.note) speak.cancel();
    // Typing instead of choosing, or starting over, is done with the photo.
    if (show.problem || show.phase === "choosing" || !text) show.clear();
    onChange({ ...wanted, text, source: text ? wanted.source : undefined });
  };
  const place = elsewhere && t(choice ? "app.origin" : "app.origin.only", { place: elsewhere, from: townName(town.from, t.lang) });
  const accessCap = access?.status === "address_cap" || access?.status === "invite_cap" ? access.status : null;
  const cap = accessCap ?? fallback;
  const capMessage = accessCap === "address_cap" ? "unified.addressCap" : accessCap === "invite_cap" ? "unified.cap" : "unified.previousCap";
  const checking = access?.status === "checking";
  const active = real && access?.status === "active" && !cap;
  const asking: Asking = {
    item: wanted.text.trim(), budget: wanted.limits.price, lang: `${wanted.speaks}-IN`,
    place: { label: [...new Set([town.from, town.name])].join(", "), lat: round(town.lat), lng: round(town.lng), state: town.state },
    invite: access?.invite ?? null, access,
  };
  const draft = searchDraft(wanted.text, String(asking.budget ?? ""), asking);
  const long = active && asking.item.length > 100;
  const exceedsDemoBudget = !checking && !active && (asking.budget ?? 0) > MAX_DEMO_BUDGET;
  const note = long ? t("unified.shorten") : empty ? t("app.empty") : speak.note ?? (placed ? place : t("unified.place"));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  // Invalidate before the next browser event, even if an older lookup finishes later.
  const identity = JSON.stringify([wanted.text, asking.budget, asking.place, asking.lang, town.id]);
  const onPreview = real?.onPreview;
  const onLooking = real?.onLooking;
  useLayoutEffect(() => {
    setPreview(null);
    setLooking(false);
    setError("");
    return () => { request.current++; };
  }, [identity, access?.invite, active]);
  useEffect(() => {
    onPreview?.(preview);
    return () => onPreview?.(null);
  }, [preview, onPreview]);
  useEffect(() => {
    onLooking?.(looking);
    return () => onLooking?.(false);
  }, [looking, onLooking]);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || checking || looking || preview || !placed || exceedsDemoBudget || (!active && waiting)) return;
    if (!asking.item || long) {
      setEmpty(!asking.item);
      field.current?.focus();
      return;
    }
    if (!active) return onFind();
    if (!real.placed || !draft) return;
    if (!access.token || access.token !== keptInvite()) return void access.refresh();
    const version = ++request.current;
    setLooking(true);
    setError("");
    try {
      const result = await previewShops(draft);
      if (version === request.current && access.token === keptInvite()) setPreview(result);
    } catch (e) {
      if (version !== request.current) return;
      if (e instanceof ApiProblem && access.denied(e.code)) return;
      if (e instanceof ApiProblem && e.code === "no_numbers") setPreview({ shops: [], web: "off" });
      else setError(searchError(e, t));
    } finally {
      if (version === request.current) setLooking(false);
    }
  };
  // The one that is about what they asked for comes first.
  const wishFor = wish.plays && PLAYS[wish.plays];
  const watch = listed(recordings).toSorted((a, b) => Number(b.id === wishFor) - Number(a.id === wishFor));
  return (
    <div className={css.ask} data-real={preview && active ? "" : undefined}>
      <form onSubmit={find} noValidate {...(HAS_API && !busy && show.drop)}>
        <h1><label htmlFor="need">{t("start.title")}</label></h1>
        <div className={css.field} data-listening={speak.phase === "listening" || undefined} data-over={show.over || undefined}>
          <Thumb show={show} t={t} />
          <Growing
            ref={field} id="need" autoComplete="off" enterKeyHint="go" maxLength={MAX_TEXT} placeholder={busy || show.thumb ? "" : t("app.placeholder")} readOnly={busy}
            aria-describedby="need-note" aria-invalid={empty || long || undefined} data-focus="" value={wanted.text} onValue={type}
          />
          {HAS_API && <><Mic speak={speak} disabled={show.busy} t={t} /><Camera show={show} disabled={speak.busy} t={t} /></>}
          <TimeLine speak={speak} />
        </div>
        <p id="need-note" className={css.note} role="status">{note}</p>
        {/* Says how long a photo is kept before the first one is taken, not after. */}
        {HAS_API && <p id="photo-note" className={css.keeps} data-now={show.quiet ? undefined : ""} role="status">{show.note}</p>}
        <Which show={show} t={t} />
        <div className={css.where}>{where}</div>
        {status}
        <Limits real={!!active} value={wanted.limits} onChange={(limits) => onChange({ ...wanted, limits })} t={t} />
        {active && <p className={css.info}>{t("unified.radius")}</p>}
        {access?.feedback && <p className={css.info} role="status">{t(access.feedback)}</p>}
        {access?.status === "error" && <p className={css.info} role="alert">{t("unified.check")} <button type="button" onClick={access.refresh}>{t("area.again")}</button></p>}
        {cap && <p className={css.info} role="status">{t(capMessage)} <a href="mailto:dnyaneshvn01@gmail.com">{t("unified.help")}</a></p>}
        {exceedsDemoBudget && <p id="demo-budget-note" className={css.info} role="status">{t("unified.demoBudget", { max: rupees(MAX_DEMO_BUDGET) })}</p>}
        {error && <p role="alert" className={css.info}>{error}</p>}
        {looking && <p role="status" className={css.info}>{t("search.looking", { place: asking.place.label })}</p>}
        {!preview && <div className={css.go}>
          {active && access.invite && <span>{t("invite.left", { left: access.invite.left_today, limit: access.invite.per_day })}</span>}
          <Button type="submit" disabled={busy || checking || looking || !placed || exceedsDemoBudget || (active ? long : Boolean(waiting))} aria-describedby={active || !placed ? "need-note" : exceedsDemoBudget ? "demo-budget-note" : waiting?.note}>
            {t(checking ? "join.loading" : active ? "unified.find" : cap ? "unified.same" : "unified.demo")}
          </Button>
        </div>}
        <div ref={instead}>
        <div role="alert" className={css.trouble}>
          {problem?.kind === "detail" ? <><p>{t("app.trouble.detail")}</p><p className={css.asked}>{problem.question}</p></>
            : problem && <p>{t(`app.trouble.${problem.kind}`)}</p>}
        </div>
        {problem && problem.kind !== "detail" && (
          <ul className={css.recorded}>
            {watch.map((r) => (
              <Line key={r.id} mark={r.mark && <Mark small seed={r.mark.seed} look={r.mark.look} />} title={(t.lang === "en" && r.item_en) || r.item} onClick={() => onWatch(r.id)}>
                {!r.search ? null : "declined" in r.search ? t("watch.declined", { town: townName(r.search.declined, t.lang) })
                  : t("watch.found", { shop: shopName(r.search.found, t.lang), price: r.search.price === null ? "" : rupees(r.search.price) })}
              </Line>
            ))}
          </ul>
        )}
        </div>
      </form>
      {active && draft && preview && <SearchPreview limits={wanted.limits} draft={draft} access={access} preview={preview}
        back={() => { setPreview(null); field.current?.focus(); }} t={t} />}
      {active && real.placed && draft && !looking && !!real.shops?.length && <details className={css.single} key={identity}>
        <summary>{t("unified.single")}</summary>
        <RealShops shops={real.shops} place={town.from} asking={asking} t={t} />
      </details>}
    </div>
  );
}

/** The contract's kinds have names; anything newer is shown as it came. */
export const kindName = (kind: string, t: Translate) => (Object.hasOwn(messages.en, `kind.${kind}`) ? t(`kind.${kind}` as MessageKey) : kind);

/**
 * What OpenStreetMap knows of the shops round a place: name, kind and how far. Nothing they said, because nobody asked.
 * Each can be asked for, once there is a search to ask it about. Never a number: the backend alone looks it up.
 */
export function RealShops({ shops, place, asking, t }: { shops: RealShop[] | null | undefined; place: string; asking?: Asking | undefined; t: Translate }) {
  const [open, setOpen] = useState<string | null>(null);
  // Still coming: the page says so above.
  if (shops === undefined) return null;
  if (!shops) return <p className={css.real} role="status">{t("real.failed")}</p>;
  return (
    <section className={css.real} aria-label={t("real.list", { place })}>
      {shops.length === 0 ? <p>{t("real.none")}</p> : (
        <ol className={css.shops}>
          {shops.map((s) => (
            <li key={s.id} data-open={open === s.id || undefined}>
              <span>{s.name_local ?? s.name}{s.name_local && <small lang="en">{s.name}</small>}</span>
              <span>{kindName(s.kind, t)}</span>
              <span>{t("km.about", { km: s.road_km })}</span>
              {asking && open !== s.id && <button type="button" className={css.askShop} onClick={() => setOpen(s.id)} aria-label={`${t("req.ask")}: ${s.name_local ?? s.name}`}>{t("req.ask")}</button>}
              {asking && open === s.id && <div className={css.opened}><ShopRequest shop={s.name_local ?? s.name} osmId={s.id} asking={asking} onClose={() => setOpen(null)} t={t} /></div>}
            </li>
          ))}
        </ol>
      )}
      <p className={css.osm} lang="en"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></p>
    </section>
  );
}

/** One search in a list of them. */
export function Line({ mark, title, children, onClick }: { mark?: ReactNode; title: string; children: ReactNode; onClick(): void }) {
  return (
    <li className={css.line}>
      <button type="button" onClick={onClick}>
        <span className={css.mark}>{mark}</span>
        <span><b>{title}</b><span>{children}</span></span>
      </button>
    </li>
  );
}
