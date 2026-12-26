import type { CallTurn } from "@reachable/run";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import type { Speech } from "@/lib/run/speech.ts";
import { Words } from "./Words.tsx";

/**
 * What a turn says. A shopkeeper's words show only once they are final: before that the recogniser can write Marathi as
 * wrong Latin text ("Oh Aya" for "हो आहे ना"). The agent's words are its own, so they show at once.
 * `heard` is what a recording's voice is saying: then nobody waits for the recogniser.
 */
export function Said({ turn, speech, clock, heard, t }: { heard?: string | undefined; turn: CallTurn; speech: Speech | undefined; clock: Clock; t: Translate }) {
  if (heard) return <Words text={heard} speech={speech} clock={clock} follow />;
  if (isPending(turn)) return <span data-pending=""><span aria-hidden="true">…</span><span className="sr-only">{t("call.speaking")}</span></span>;
  return <Words text={turn.text} speech={speech} clock={clock} />;
}

export const isPending = (turn: CallTurn) => turn.speaker === "shop" && !turn.final;
