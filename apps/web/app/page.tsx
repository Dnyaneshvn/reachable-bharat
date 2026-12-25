import { redirect } from "next/navigation";

/** The real pages start once the design gate passes. Until then the site is the lab. */
export default function Home() {
  redirect("/lab");
}
