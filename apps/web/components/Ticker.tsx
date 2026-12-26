import type { RunState } from "@reachable/run";
import { markSeed } from "@/scene/model.ts";
import type { Translate } from "@/lib/i18n/index.ts";
import type { Clock } from "@/lib/run/clock.ts";
import { speeches } from "@/lib/run/speech.ts";
import { Mark } from "./Mark.tsx";
import css from "./Ticker.module.css";
import { isPending, Said } from "./Said.tsx";
import { ShopName } from "./ShopName.tsx";
import { ToneChip } from "./Transcript.tsx";
import { answerOf } from "@/lib/run/outcome.ts";
import type { Voices } from "@/lib/run/voices.ts";

/** The latest call in three lines: who, what was just said, and what it means in English. */
export function Ticker({ state, clock, voices, sound = false, t }: { state: RunState; clock: Clock; voices?: Voices | null; sound?: boolean; t: Translate }) {
  const call = state.calls.at(-1);
  const lead = state.leads.find((l) => l.lead_id === call?.lead_id);
  if (!call || !lead) return null;
  const verdict = state.verdicts[lead.lead_id];
  const judged = verdict?.call_id === call.call_id ? verdict : null;
  const turn = call.turns.at(-1);
  const tone = turn && call.tones[turn.turn_id];
  const connected = call.status === "connected";
  const status = judged ? t(`verdict.${answerOf(state, lead)}`) : call.ended && connected ? t("status.ended") : call.status ? t(`status.${call.status}`) : t("status.dialing");
  return (
    <section className={css.ticker} data-verdict={judged?.has_item} aria-live="off">
      <div className={css.mark}>
        <Mark small key={call.call_id} seed={markSeed(lead.run, lead.shop.id)} look={judged?.has_item ?? (connected ? "live" : "empty")} draw={!judged || judged.has_item === "unknown"} />
      </div>
      <header>
        <h2><ShopName shop={lead.shop} lang={t.lang} /></h2>
        <p className={css.status}>{status}</p>
      </header>
      {turn && (
        <div className={css.said} key={turn.turn_id}>
          {tone && <ToneChip tone={tone} t={t} />}
          <p lang={turn.lang} data-speaker={turn.speaker}>
            <Said turn={turn} speech={speeches(state.events, call, voices).at(-1)} clock={clock} heard={sound ? voices?.words.get(turn.turn_id) : undefined} t={t} />
          </p>
          <p lang="en" className={css.gloss}>{(!isPending(turn) && turn.gloss_en) || "\u00a0"}</p>
        </div>
      )}
    </section>
  );
}
