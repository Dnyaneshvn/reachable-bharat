"use client";

import { useSyncExternalStore } from "react";

/** The page's phone layout, as the CSS has it: under 760 px wide. */
const QUERY = "(max-width: 759px)";
const subscribe = (f: () => void) => {
  const list = matchMedia(QUERY);
  list.addEventListener("change", f);
  return () => list.removeEventListener("change", f);
};
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);
