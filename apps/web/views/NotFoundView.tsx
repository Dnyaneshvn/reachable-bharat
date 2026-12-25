"use client";

import { LinkButton } from "@/components/Button.tsx";
import { translator } from "@/lib/i18n/index.ts";
import { useLang } from "@/lib/i18n/use-lang.ts";
import css from "./NotFoundView.module.css";

export function NotFoundView() {
  const [lang] = useLang();
  const t = translator(lang);
  return (
    <main className={css.page}>
      <h1>{t("missing.title")}</h1>
      <LinkButton href="/">{t("missing.home")}</LinkButton>
    </main>
  );
}
