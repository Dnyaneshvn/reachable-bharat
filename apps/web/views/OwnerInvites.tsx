"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { createInvite, listInvites, switchOff, type ListedInvite } from "@/lib/live/requests.ts";
import css from "./OwnerView.module.css";

export function OwnerInvites({ ownerKey, t }: { ownerKey: string; t: Translate }) {
  const [rows, setRows] = useState<ListedInvite[] | null>(null);
  const [created, setCreated] = useState<{ id: string; link: string } | null>(null);
  const link = created?.link;
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    listInvites(ownerKey).then(list => {
      if (active) setRows(list);
    }, e => {
      if (active) setError(e instanceof ApiProblem && e.said || t("owner.err.offline"));
    });
    return () => { active = false; };
  }, [ownerKey, revision, t]);

  const change = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      setRevision(n => n + 1);
    } catch (e) {
      setError(e instanceof ApiProblem && e.said || t("owner.err.offline"));
    } finally {
      setBusy(false);
    }
  };
  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const label = String(data.get("label")).trim();
    if (!label) return;
    void change(async () => {
      const made = await createInvite(ownerKey, {
        label, kind: data.get("kind") === "reviewers" ? "reviewers" : "person", per_day: Number(data.get("limit")),
      });
      setCopied(false);
      setCreated({ id: made.id, link: new URL(made.link, location.origin).href });
    });
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch { document.querySelector<HTMLInputElement>("#invite-link")?.select(); }
  };
  return (
    <>
      {link ? <div className={css.once} role="status">
        <label htmlFor="invite-link">{t("inv.once")}</label>
        <input id="invite-link" readOnly value={link} onFocus={e => e.target.select()} />
        <div className={css.act}>
          <Button onClick={() => void copy()}>{t(copied ? "req.copied" : "req.copy")}</Button>
          <Button look="plain" onClick={() => setCreated(null)}>{t("inv.dismiss")}</Button>
        </div>
      </div> : <form className={css.make} onSubmit={create}>
        <label>{t("inv.label")}<input name="label" required maxLength={120} pattern=".*\S.*" /></label>
        <label>{t("inv.kind")}<select name="kind">
          <option value="person">{t("inv.person")}</option>
          <option value="reviewers">{t("inv.reviewers")}</option>
        </select></label>
        <label>{t("inv.limit")}<input name="limit" type="number" required min={1} max={10} defaultValue={5} /></label>
        <Button type="submit" disabled={busy}>{t("inv.make")}</Button>
      </form>}
      {error && <p role="alert" className={css.problem}>{error}</p>}
      <div className={css.bar}><button disabled={busy} onClick={() => setRevision(n => n + 1)}>{t("owner.refresh")}</button></div>
      {rows?.length === 0 && <p className={css.small}>{t("inv.none")}</p>}
      <ul className={css.invites}>
        {rows?.map(row => <li key={row.id}>
          <div>
            <h2 className={css.item}>{row.label}</h2>
            <p className={css.state}>{t(`inv.${row.kind}`)} · {t("inv.usage", { used: row.calls_today, limit: row.per_day })}</p>
            <p className={css.small}>{t("inv.last", { date: row.last_used_at ? new Date(row.last_used_at).toLocaleString(`${t.lang}-IN`, { dateStyle: "medium", timeStyle: "short" }) : t("inv.never") })}</p>
          </div>
          <span data-on={row.on}>{t(row.on ? "inv.on" : "inv.off")}</span>
          {row.on && <button disabled={busy} onClick={() => {
            if (confirm(t("inv.confirm", { label: row.label }))) void change(async () => {
              await switchOff(ownerKey, row.id);
              if (created?.id === row.id) setCreated(null);
            });
          }}>{t("inv.disable")}</button>}
        </li>)}
      </ul>
    </>
  );
}
