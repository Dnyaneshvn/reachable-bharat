"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "@/components/Button.tsx";
import { Growing } from "@/components/Growing.tsx";
import { Mark } from "@/components/Mark.tsx";
import { Camera, Thumb, useShow, Which } from "@/components/Show.tsx";
import { Mic, TimeLine, useSpeak } from "@/components/Speak.tsx";
import type { Limits as Values } from "@/lib/app/limits.ts";
import { messages, rupees, shopName, townName, type MessageKey, type Translate } from "@/lib/i18n/index.ts";
import { round, type RealShop } from "@/lib/app/places.ts";
import type { Town } from "@/lib/app/towns.ts";
import { HAS_API, type Source } from "@/lib/live/api.ts";
import type { SearchProblem } from "@/lib/live/use-search.ts";
import { match } from "@/lib/run/match.ts";
import { listed } from "@/lib/run/listed.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import css from "./Ask.module.css";
import { Limits } from "./Limits.tsx";
import { callsLine, langName } from "./Place.tsx";
import { INVITE_RECOVERED } from "@/lib/live/access.ts";
import { INVITE_KEY, checkInvite, forgetInvite, keptInvite, type Invite } from "@/lib/live/invites.ts";
import { SearchForm, type ShowPreview } from "./SearchForm.tsx";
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
  real?: { resume?: boolean; onPreview?: ShowPreview; onLooking?(looking: boolean): void; placed?: boolean; shops: RealShop[] | null | undefined; onDemo(): void; status?: ReactNode } | undefined;
  /** A place chosen anywhere whose area isn't in: its shops don't exist yet, so the search can't start. `note`: the id
   * of the line that says why. */
  waiting?: { note: string } | undefined;
  /** The place line, which opens the picker; Demo · Real shops beside the call language; the area's line. */
  where?: ReactNode;
  switcher?: ReactNode;
  status?: ReactNode;
  t: Translate;
}

/** "Calls in Tamil", in the language chosen in the settings. Why it is Hindi, when that is the place's own reason. */
export function callsIn(town: Town, speaks: string, t: Translate) {
  return town.place && speaks === town.lang.slice(0, 2) ? callsLine(town, t) : t("place.calls", { lang: langName(speaks, t.lang) });
}

const EXAMPLES = ["start.example.1", "start.example.2", "start.example.3"] as const;

/** The first page: the question, its limits, and the language the shops are called in. */
export function Ask({ wanted, onChange, onFind, problem, recordings, town, choice, onWatch, real, waiting, where, switcher, status, t }: Props) {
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
  const note = empty ? t("app.empty") : speak.note ?? place;
  const find = (e: FormEvent) => {
    e.preventDefault();
    if (busy || waiting) return;
    if (wanted.text.trim()) return onFind();
    setEmpty(true);
    field.current?.focus();
  };
  // The one that is about what they asked for comes first.
  const wishFor = wish.plays && PLAYS[wish.plays];
  const watch = listed(recordings).toSorted((a, b) => Number(b.id === wishFor) - Number(a.id === wishFor));
  if (real) return (
    <div className={css.ask} data-real="">
      <div className={css.where}>{where}{switcher}</div>
      <RealAsk {...real} place={town.from} asking={{
        item: wanted.text.trim(), budget: wanted.limits.price, lang: `${wanted.speaks}-IN`,
        place: { label: [...new Set([town.from, town.name])].join(", "), lat: round(town.lat), lng: round(town.lng), state: town.state },
      }} t={t} />
    </div>
  );
  return (
    <form className={css.ask} onSubmit={find} noValidate {...(HAS_API && !busy && show.drop)}>
      <h1><label htmlFor="need">{t("start.title")}</label></h1>
      <div className={css.field} data-listening={speak.phase === "listening" || undefined} data-over={show.over || undefined}>
        <Thumb show={show} t={t} />
        <Growing
          ref={field} id="need" autoComplete="off" enterKeyHint="go" maxLength={MAX_TEXT} placeholder={busy || show.thumb ? "" : t("app.placeholder")} readOnly={busy}
          aria-describedby="need-note" aria-invalid={empty || undefined} data-focus="" value={wanted.text} onValue={type}
        />
        {HAS_API && <><Mic speak={speak} disabled={show.busy} t={t} /><Camera show={show} disabled={speak.busy} t={t} /></>}
        <TimeLine speak={speak} />
      </div>
      <p id="need-note" className={css.note} role="status">{note}</p>
      {/* Says how long a photo is kept before the first one is taken, not after. */}
      {HAS_API && <p id="photo-note" className={css.keeps} data-now={show.quiet ? undefined : ""} role="status">{show.note}</p>}
      <Which show={show} t={t} />
      <div className={css.where}>{where}<p className={css.calls}>{callsIn(town, wanted.speaks, t)}</p>{switcher}</div>
      {status}
      <Limits value={wanted.limits} onChange={(limits) => onChange({ ...wanted, limits })} t={t} />
      <div className={css.go}><Button type="submit" disabled={busy || Boolean(waiting)} aria-describedby={waiting?.note}>{t("app.find")}</Button></div>
      <p className={css.examples}>
        <span>{t("start.examples")}</span>
        {EXAMPLES.map((key) => <button key={key} type="button" onClick={() => type(t(key))}>{t(key)}</button>)}
      </p>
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
  );
}

/** The contract's kinds have names; anything newer is shown as it came. */
export const kindName = (kind: string, t: Translate) => (Object.hasOwn(messages.en, `kind.${kind}`) ? t(`kind.${kind}` as MessageKey) : kind);

/** Only a verified invite unlocks the search and individual shop actions. */
export function RealAsk({ resume, onPreview, onLooking, placed = true, shops, onDemo, status, place, asking, t }: { resume?: boolean; onPreview?: ShowPreview; onLooking?(looking: boolean): void; placed?: boolean; shops: RealShop[] | null | undefined; onDemo(): void; status?: ReactNode; place: string; asking?: Asking | undefined; t: Translate }) {
  const [search, setSearch] = useState(false);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [check, setCheck] = useState<"loading" | "error" | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let revision = 0;
    const refresh = async () => {
      const id = ++revision;
      const token = keptInvite();
      setInvite(null);
      setSearch(!!resume);
      setCheck(token ? "loading" : null);
      if (!token) return;
      try {
        const info = await checkInvite(token);
        if (revision !== id) return;
        setInvite(keptInvite() === token ? info : null);
        setCheck(null);
      } catch {
        if (revision === id) setCheck("error");
      }
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === INVITE_KEY) void refresh();
    };
    void refresh();
    window.addEventListener(INVITE_RECOVERED, refresh);
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => {
      revision++;
      window.removeEventListener(INVITE_RECOVERED, refresh);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restored);
    };
  }, [retry, resume]);
  if (search && invite && asking) return <SearchForm onPreview={onPreview} onLooking={onLooking} asking={{ ...asking, invite }} onClose={() => setSearch(false)} t={t} />;
  return (
    <div className={css.realAsk}>
      {invite && <p className={css.allowance}>{t("access.approved", { limit: invite.per_day })} · {t("wait.left", { left: invite.left_today })}</p>}
      {check ? <div role="status" className={css.next}>
        {check === "loading" ? t("join.loading") : <>
          <p>{t("invite.checkError")}</p>
          <Button look="plain" onClick={() => setRetry(n => n + 1)}>{t("area.again")}</Button>
          <Button look="plain" onClick={() => { forgetInvite(); setRetry(n => n + 1); }}>{t("join.forget")}</Button>
        </>}
      </div> : <p className={css.next}><b>{t(invite ? invite.left_today ? "invite.now" : "search.day" : "access.only")}</b></p>}
      {/* It waits for a place the buyer chose: the picker above is open for it. */}
      {invite && asking && <Button disabled={!placed} onClick={() => setSearch(true)}>{t("search.find")}</Button>}
      {!check && !invite && <LinkButton look="main" href="/waitlist">{t("access.ask")}</LinkButton>}
      <p className={css.instead}><button type="button" onClick={onDemo}>{t("real.demo", { place })}</button></p>
      {status}
      <RealShops shops={shops} place={place} asking={invite && asking ? { ...asking, invite } : undefined} t={t} />
    </div>
  );
}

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
