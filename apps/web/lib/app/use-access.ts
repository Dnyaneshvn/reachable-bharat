"use client";

import type { MessageKey } from "@/lib/i18n/index.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { INVITE_RECOVERED, WAITLIST, recoverAccess, savedAccess } from "@/lib/live/access.ts";
import { checkInvite, forgetInvite, INVITE_KEY, keptInvite, type Invite } from "@/lib/live/invites.ts";

type Status = "checking" | "guest" | "waiting" | "error" | "active" | "invite_cap" | "address_cap";
type Access = { status: Status; invite?: Invite; token?: string; feedback?: MessageKey };

export function useAccess() {
  const [access, setAccess] = useState<Access>({ status: "checking" });
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const token = keptInvite();
    if (!token) return setAccess({ status: savedAccess() ? "waiting" : "guest" });
    setAccess({ status: "checking" });
    try {
      const invite = await checkInvite(token, () => version === revision.current);
      if (version !== revision.current) return;
      if (invite && keptInvite() === token) {
        setAccess({ status: invite.left_today > 0 ? "active" : "invite_cap", invite, token });
      } else setAccess({ status: "guest" });
    } catch {
      if (version === revision.current) setAccess({ status: "error" });
    }
  }, []);
  const recover = useCallback(async (): Promise<void> => {
    const version = ++revision.current;
    setAccess({ status: "checking" });
    const result = await recoverAccess(() => version === revision.current);
    if (version !== revision.current) return;
    if (keptInvite()) return refresh();
    if (savedAccess()) setAccess({ status: "waiting", feedback: result?.status === "waiting" ? "access.waiting" : "unified.check" });
    else setAccess({ status: "guest", feedback: result?.status === "declined" ? "access.declined" : "join.invalid" });
  }, [refresh]);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key === INVITE_KEY || e.key === WAITLIST) void refresh();
    };
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) void refresh();
    };
    void refresh();
    window.addEventListener(INVITE_RECOVERED, refresh);
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => {
      revision.current++;
      window.removeEventListener(INVITE_RECOVERED, refresh);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restored);
    };
  }, [refresh]);

  function denied(code: string) {
    if (access.token !== keptInvite()) { void refresh(); return true; }
    if (code === "invite_required" || code === "invite_off") {
      forgetInvite();
      void refresh();
    } else if (code === "invite_cap") setAccess({ status: "invite_cap" });
    // The start endpoints use daily_cap for the submitting address. The result
    // page handles the shared daily call cap separately.
    else if (code === "daily_cap") setAccess({ status: "address_cap" });
    else return false;
    return true;
  }
  return { ...access, refresh, recover, denied };
}

export type SearchAccess = ReturnType<typeof useAccess>;
