import Link from "next/link";
import type { ComponentProps } from "react";
import css from "./Button.module.css";

type Look = "main" | "plain";
const name = (look: Look) => `${css.button} ${css[look]}`;

export function Button({ look = "main", ...props }: Omit<ComponentProps<"button">, "className"> & { look?: Look }) {
  return <button type="button" {...props} className={name(look)} />;
}

export function LinkButton({ look = "plain", ...props }: Omit<ComponentProps<typeof Link>, "className"> & { look?: Look }) {
  return <Link {...props} className={name(look)} />;
}
