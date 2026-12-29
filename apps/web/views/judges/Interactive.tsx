"use client";

import { useState, type ReactNode } from "react";
import { Button, LinkButton } from "@/components/Button.tsx";
import { useAccess } from "@/lib/app/use-access.ts";
import { translator } from "@/lib/i18n/index.ts";
import { PLACES } from "@/lib/speaks/where.ts";
import { TestPhone } from "../app/TestPhone.tsx";
import { HearCall } from "../home/HearCall.tsx";
import { useArrival } from "../home/use-story.ts";
import css from "../JudgeGuide.module.css";

const t = translator("en");
const { lng, lat } = PLACES.kn;
const place = { lng, lat, label: "Bengaluru", state: "Karnataka" };

export function Reveal({ children, className = "" }: { children: ReactNode; className?: string | undefined }) {
  const ref = useArrival<HTMLDivElement>();
  return <div ref={ref} className={`${className} ${css.reveal}`}>{children}</div>;
}

export function GuideCall() {
  return <HearCall t={t} />;
}

export function JudgePhone({ item }: { item: string }) {
  const access = useAccess();
  const [open, setOpen] = useState(false);
  const draft = { item, place, lang: "en-IN" };
  const { invite, status } = access;
  return <div className={css.phonePanel}>
    <div className={css.phoneMain}>
      {open && status === "active" && invite ?
        <TestPhone draft={draft} access={access} left={invite.left_today} close={() => setOpen(false)} t={t} /> : <>
          <h3>On your phone</h3>
          {status === "active" && invite ? <>
            <p>{t("invite.left", { left: invite.left_today, limit: invite.per_day })}</p>
            <Button onClick={() => setOpen(true)}>Call my phone</Button>
          </> : status === "checking" ? <p role="status">Checking invite access…</p> :
            status === "error" ? <>
              <p role="status">{t("unified.check")}</p>
              <Button look="plain" onClick={() => void access.refresh()}>Check again</Button>
            </> : status === "invite_cap" || status === "address_cap" ?
              <p role="status">{t(status === "invite_cap" ? "search.day" : "unified.addressCap")}</p> : <>
                <p>Open your personal reviewer invite in this browser, then return here to get a test call on your own Indian mobile number.</p>
                <LinkButton href="/waitlist">Request an invite</LinkButton>
              </>}
        </>}
    </div>
    <div className={css.browserTry}>
      <LinkButton href={`/try?${new URLSearchParams({ item })}`}>Try in your browser</LinkButton>
      <p>Use your microphone to play the shopkeeper. No invite needed.</p>
    </div>
  </div>;
}
