"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import { INVITE_RECOVERED, recoverAccess } from "@/lib/live/access.ts";
import css from "./WaitlistBackup.module.css";

export function WaitlistBackup() {
  const path = usePathname();
  const [lang] = useLang();
  const [declined, setDeclined] = useState(false);
  useEffect(() => {
    if (path !== "/" && path !== "/app" && path !== "/waitlist") return;
    let active = true;
    void recoverAccess(() => active).then(result => {
      if (!active) return;
      if (result && result.status !== "waiting") window.dispatchEvent(new Event(INVITE_RECOVERED));
      if (result?.status === "declined") setDeclined(true);
    });
    return () => { active = false; };
  }, [path]);
  const t = translator(lang);
  return declined ? <aside className={css.notice} role="status">
    {t("access.declined")}
    <button type="button" onClick={() => setDeclined(false)}>{t("inv.dismiss")}</button>
  </aside> : null;
}
