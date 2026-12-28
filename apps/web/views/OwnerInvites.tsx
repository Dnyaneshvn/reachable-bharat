"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/Button.tsx";
import type { Translate } from "@/lib/i18n/index.ts";
import { decideAccess, ownerAccess, fullInvite, inviteMessage, type Approval, type Category } from "@/lib/live/access.ts";
import { ApiProblem } from "@/lib/live/api.ts";
import { createInvite, listInvites, switchOff, type ListedInvite } from "@/lib/live/requests.ts";
import css from "./OwnerView.module.css";

export function OwnerInvites({ ownerKey, t }: { ownerKey: string; t: Translate }) {
  const [access, setAccess] = useState<Awaited<ReturnType<typeof ownerAccess>> | null>(null);
  const [approval, setApproval] = useState<Approval | null>(null);
  const waiting = access?.filter(row => row.status === "waiting");
  const approved = access?.filter(row => row.status === "approved");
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
    ownerAccess(ownerKey).then(list => {
      if (active) setAccess(list);
    }, e => {
      if (active) setError(e instanceof ApiProblem && e.said || t("owner.err.offline"));
    });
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
  const decide = (id: string, category: Category | null) => void change(async () => {
    const result = await decideAccess(ownerKey, id, category);
    if (result.status === "approved" && result.invite_link) setApproval(result);
    setAccess(list => list?.filter(row => row.id !== id) ?? null);
  });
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
      <section className={css.access}>
        <h2 className={css.item}>{t("access.title")}</h2>
        {approval && <ApprovalCard approval={approval} onClose={() => setApproval(null)} t={t} />}
        {waiting?.length === 0 && <p className={css.small}>{t("access.none")}</p>}
        {waiting?.map(row => <article key={row.id}>
          <h3 className={css.shop}>{row.name}</h3>
          <time className={css.small} dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(`${t.lang}-IN`, { dateStyle: "medium", timeStyle: "short" })}</time>
          {row.place && <p className={css.small}>{row.place}</p>}
          {row.note && <p className={css.state}>{row.note}</p>}
          <div className={css.act}>
            {(["tester", "real_search"] as const).map(category => <Button key={category} disabled={busy || !!approval} onClick={() => decide(row.id, category)}>{t(`access.${category}`)}</Button>)}
            <Button look="plain" disabled={busy} onClick={() => decide(row.id, null)}>{t("owner.decline")}</Button>
          </div>
        </article>)}
        {!!approved?.length && <details className={css.approved}>
          <summary>{t("wait.approved")} ({approved.length})</summary>
          {approved.map(row => <p key={row.id}>{row.invite_label || row.name}
            {row.approved_at && <time dateTime={row.approved_at}> · {new Date(row.approved_at).toLocaleString(`${t.lang}-IN`, { dateStyle: "medium", timeStyle: "short" })}</time>}
          </p>)}
        </details>}
      </section>
      <h2 className={css.item}>{t("inv.title")}</h2>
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

export function ApprovalCard({ approval, onClose, t }: { approval: Approval; onClose(): void; t: Translate }) {
  const [copied, setCopied] = useState<"email" | "message" | null>(null);
  const [manual, setManual] = useState("");
  const copy = async (field: "email" | "message") => {
    const value = field === "email" ? approval.email : inviteMessage(approval);
    try {
      await navigator.clipboard.writeText(value);
      setManual("");
      setCopied(field);
    } catch { setManual(value); }
  };
  return <div className={css.once} role="status">
    <p className={css.small}>{t("wait.once")}</p>
    <h3 className={css.item}>{approval.name}</h3>
    <p>{approval.email}</p>
    <p className={css.inviteLink} aria-label={t("wait.link")}>{fullInvite(approval.invite_link)}</p>
    <div className={css.act}>
      <Button onClick={() => void copy("email")}>{t(copied === "email" ? "req.copied" : "wait.copyEmail")}</Button>
      <Button onClick={() => void copy("message")}>{t(copied === "message" ? "req.copied" : "wait.copyMessage")}</Button>
      <Button look="plain" onClick={onClose}>{t("inv.dismiss")}</Button>
    </div>
    {manual && <textarea readOnly value={manual} aria-label={t("req.copy")} onFocus={e => e.target.select()} />}
  </div>;
}
