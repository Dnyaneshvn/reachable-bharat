"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo.tsx";
import { Mark } from "@/components/Mark.tsx";
import { findKept, forget, forgetting, groupKept, outcomeOf, useSearches, type Forgetting, type Kept } from "@/lib/app/searches.ts";
import type { Town } from "@/lib/app/towns.ts";
import { rupees, shopName, townName, type Translate } from "@/lib/i18n/index.ts";
import { listed } from "@/lib/run/listed.ts";
import type { RecordingInfo } from "@/lib/run/recordings.ts";
import type { Mode } from "./Mode.tsx";
import { ownName } from "./Place.tsx";
import css from "./Panel.module.css";

const LOOK = { found: "yes", none: "no", stopped: "unknown", open: "unknown" } as const;
/** Examples shown before "Show all". */
const FEW = 4;

export interface Settings {
  town: Town;
  /** The language the shops are called in, two letters, and the ones it can be. */
  speaks: string;
  spoken: readonly string[];
  onSpeaks(next: string): void;
  english: boolean;
  onEnglish(on: boolean): void;
  sound: boolean;
  onSound(on: boolean): void;
  mode: Mode;
  onMode(next: Mode): void;
}

interface Props {
  /** Folded to its strip. On a phone it is a drawer instead, and `open` says whether it is out. */
  folded: boolean;
  onFold(folded: boolean): void;
  phone: { open: boolean; onClose(): void } | null;
  onNew(): void;
  onOpen(one: Kept): void;
  onRecord(one: Kept): void;
  onWatch(id: string): void;
  recordings: RecordingInfo[];
  settings: Settings;
  t: Translate;
}

/** Everything that isn't this search: a new one, the old ones, the examples, the settings. */
export function Panel({ folded, onFold, phone, onNew, onOpen, onRecord, onWatch, recordings, settings, t }: Props) {
  const [typed, setTyped] = useState("");
  const [setting, setSetting] = useState(false);
  const find = useRef<HTMLInputElement>(null);
  const shut = phone ? !phone.open : folded;
  // Opened to search: the box gets the focus once the panel is out.
  const [toFind, setToFind] = useState(false);
  useEffect(() => {
    if (!shut && toFind) {
      find.current?.focus();
      setToFind(false);
    }
  }, [shut, toFind]);
  useEffect(() => {
    if (!phone?.open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") phone.onClose(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [phone]);
  const done = (f: () => void) => () => { f(); phone?.onClose(); };

  if (!phone && folded) return (
    <nav className={css.strip} aria-label={t("panel.label")}>
      <Link href="/" className={css.mark} aria-label={t("nav.home")}><Logo name="" /></Link>
      <Icon label={t("panel.unfold")} onClick={() => onFold(false)}><path d="M3 4h14v12H3zM8 4v12" /></Icon>
      <Icon label={t("app.new")} onClick={onNew}><path d="M10 4v12M4 10h12" /></Icon>
      <Icon label={t("panel.find")} onClick={() => { setToFind(true); onFold(false); }}><circle cx="9" cy="9" r="5" /><path d="m13 13 4 4" /></Icon>
      <Icon label={t("settings")} onClick={() => { setSetting(true); onFold(false); }}><path d="M3 6h14M3 14h14" /><circle cx="7" cy="6" r="1.8" /><circle cx="13" cy="14" r="1.8" /></Icon>
    </nav>
  );
  return (
    <>
      {phone && <div className={css.scrim} data-open={phone.open || undefined} aria-hidden="true" onClick={phone.onClose} />}
      <nav className={css.panel} data-drawer={phone ? "" : undefined} data-open={phone?.open || undefined} aria-label={t("panel.label")} inert={phone && !phone.open ? true : undefined}>
        <div className={css.head}>
          <Link href="/" className={css.brand} aria-label={t("nav.home")}><Logo name={t("brand")} /></Link>
          {phone ? <Icon label={t("panel.close")} onClick={phone.onClose}><path d="m5 5 10 10M15 5 5 15" /></Icon>
            : <Icon label={t("panel.fold")} onClick={() => onFold(true)}><path d="M3 4h14v12H3zM8 4v12" /></Icon>}
        </div>
        <button type="button" className={css.new} onClick={done(onNew)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>{t("app.new")}
        </button>
        <label className={css.find}>
          <span className="sr-only">{t("panel.find")}</span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5" /><path d="m13 13 4 4" /></svg>
          <input ref={find} type="search" value={typed} placeholder={t("panel.find")} maxLength={80} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <div className={css.lists}>
          <Kepts typed={typed} onOpen={(k) => done(() => onOpen(k))()} onRecord={(k) => done(() => onRecord(k))()} t={t} />
          {!typed && <Examples recordings={recordings} onWatch={(id) => done(() => onWatch(id))()} t={t} />}
        </div>
        <div className={css.foot}>
          <button type="button" className={css.settingsOpen} aria-expanded={setting} onClick={() => setSetting(!setting)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 14h14" /><circle cx="7" cy="6" r="1.8" /><circle cx="13" cy="14" r="1.8" /></svg>
            {t("settings")}
          </button>
          {setting && <SettingsPanel {...settings} t={t} />}
          {/* Signing in for real calls comes later. The room for it is kept, and nothing is in it yet. */}
          <div className={css.account} />
        </div>
      </nav>
    </>
  );
}

function Icon({ label, onClick, children }: { label: string; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" className={css.icon} aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 20 20" aria-hidden="true">{children}</svg>
    </button>
  );
}

/** This browser's searches, today's first. Typing narrows them by item, place or a shop's name. */
export function Kepts({ typed, onOpen, onRecord, t, now }: { typed: string; onOpen(k: Kept): void; onRecord(k: Kept): void; t: Translate; now?: number }) {
  const all = useSearches();
  const found = useMemo(() => findKept(all, typed), [all, typed]);
  // The day changes at midnight; the panel is drawn again often enough for that.
  const { today, earlier } = groupKept(found, now ?? Date.now());
  if (all.length === 0) return <p className={css.empty}>{t("panel.empty")}</p>;
  if (found.length === 0) return <p className={css.empty}>{t("panel.find.none")}</p>;
  return (
    <>
      {today.length > 0 && <Group title={t("panel.today")}>{today.map((k) => <KeptLine key={k.id} k={k} onOpen={onOpen} onRecord={onRecord} t={t} />)}</Group>}
      {earlier.length > 0 && <Group title={t("panel.earlier")}>{earlier.map((k) => <KeptLine key={k.id} k={k} onOpen={onOpen} onRecord={onRecord} t={t} />)}</Group>}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={css.group} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

function KeptLine({ k, onOpen, onRecord, t }: { k: Kept; onOpen(k: Kept): void; onRecord(k: Kept): void; t: Translate }) {
  const end = outcomeOf(k);
  return (
    <li className={css.line}>
      <button type="button" className={css.main} onClick={() => onOpen(k)}>
        <span className={css.dot}><Mark small seed={k.id} look={LOOK[end]} /></span>
        <span>
          <b>{(t.lang === "en" && k.item_en) || k.item}</b>
          <span><span data-end={end}>{t(`list.${end}`)}</span>{k.place && <> · {k.place.split(", ").map((part) => townName(part, t.lang)).join(", ")}</>}</span>
        </span>
      </button>
      <button type="button" className={css.all} onClick={() => onRecord(k)} aria-label={`${t("result.all")}: ${(t.lang === "en" && k.item_en) || k.item}`}>{t("result.all")}</button>
    </li>
  );
}

function Examples({ recordings, onWatch, t }: { recordings: RecordingInfo[]; onWatch(id: string): void; t: Translate }) {
  const [all, setAll] = useState(false);
  const list = listed(recordings);
  if (list.length === 0) return null;
  const shown = all ? list : list.slice(0, FEW);
  return (
    <Group title={t("panel.examples")}>
      {shown.map((r) => (
        <li key={r.id} className={css.line}>
          <button type="button" className={css.main} onClick={() => onWatch(r.id)}>
            <span className={css.dot}>{r.mark && <Mark small seed={r.mark.seed} look={r.mark.look} />}</span>
            <span>
              <b>{(t.lang === "en" && r.item_en) || r.item}</b>
              <span>{!r.search ? t("app.recorded") : "declined" in r.search ? t("watch.declined", { town: townName(r.search.declined, t.lang) })
                : t("watch.found", { shop: shopName(r.search.found, t.lang), price: r.search.price === null ? "" : rupees(r.search.price) })}</span>
            </span>
          </button>
        </li>
      ))}
      {!all && list.length > FEW && <li><button type="button" className={css.more} onClick={() => setAll(true)}>{t("panel.examples.all", { n: list.length })}</button></li>}
    </Group>
  );
}

/** Call language, English lines, sound, Demo or Real shops, and the history, which goes only after a second yes. */
export function SettingsPanel({ town, speaks, spoken, onSpeaks, english, onEnglish, sound, onSound, mode, onMode, t }: Settings & { t: Translate }) {
  const [step, setStep] = useState<Forgetting>("idle");
  const act = (a: "ask" | "yes" | "no") => {
    const next = forgetting(step, a);
    if (next.wipe) forget();
    setStep(next.now);
  };
  const all = useSearches();
  const name = useId();
  return (
    <div className={css.settings}>
      <fieldset>
        <legend>{t("settings.speaks")}</legend>
        <div className={css.choice}>
          {spoken.map((l) => (
            <label key={l} lang={l}>
              <input type="radio" name={`${name}-speaks`} value={l} checked={l === speaks} onChange={() => onSpeaks(l)} />{ownName(l)}
            </label>
          ))}
        </div>
      </fieldset>
      <Two legend={t("settings.english")} on={english} onChange={onEnglish} name={`${name}-en`} t={t} />
      <Two legend={t("settings.sound")} on={sound} onChange={onSound} name={`${name}-sound`} t={t} />
      <fieldset>
        <legend>{t("settings.shops")}</legend>
        <div className={css.choice}>
          {(["demo", "real"] as const).map((m) => (
            <label key={m}><input type="radio" name={`${name}-mode`} checked={mode === m} onChange={() => onMode(m)} />{t(`mode.${m}`)}</label>
          ))}
        </div>
      </fieldset>
      <div className={css.forget}>
        {step === "asking" ? (
          <div role="alertdialog" aria-labelledby={`${name}-ask`}>
            <p id={`${name}-ask`}>{t("settings.forget.ask")}</p>
            <div>
              <button type="button" data-yes="" onClick={() => act("yes")}>{t("settings.forget.yes")}</button>
              <button type="button" autoFocus onClick={() => act("no")}>{t("settings.forget.no")}</button>
            </div>
          </div>
        ) : all.length === 0 ? <p role="status">{t(step === "done" ? "settings.forget.done" : "settings.forget.empty")}</p>
          : <button type="button" onClick={() => act("ask")}>{t("settings.forget")}</button>}
      </div>
    </div>
  );
}

function Two({ legend, on, onChange, name, t }: { legend: string; on: boolean; onChange(on: boolean): void; name: string; t: Translate }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className={css.choice}>
        <label><input type="radio" name={name} checked={on} onChange={() => onChange(true)} />{t("settings.on")}</label>
        <label><input type="radio" name={name} checked={!on} onChange={() => onChange(false)} />{t("settings.off")}</label>
      </div>
    </fieldset>
  );
}
