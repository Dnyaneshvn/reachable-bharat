import Link from "next/link";
import type { ComponentProps } from "react";
import css from "./Button.module.css";

type Look = "main" | "plain";
const name = (look: Look, on: "dark" | "paper") => `${css.button} ${css[look]} ${css[on]}`;

export function Button({ look = "main", on = "dark", ...props }: Omit<ComponentProps<"button">, "className"> & { look?: Look; on?: "dark" | "paper" }) {
  return <button type="button" {...props} className={name(look, on)} />;
}

export function LinkButton({ look = "plain", on = "dark", ...props }: Omit<ComponentProps<typeof Link>, "className"> & { look?: Look; on?: "dark" | "paper" }) {
  return <Link {...props} className={name(look, on)} />;
}
