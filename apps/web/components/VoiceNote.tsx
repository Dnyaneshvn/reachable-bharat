import type { Translate } from "@/lib/i18n/index.ts";
import type { CallVoice } from "@/lib/run/voices.ts";
import css from "./VoiceNote.module.css";

/** Whose voices these are. Stands under the words for as long as the sound is on. Nothing for a call that has none. */
export function VoiceNote({ call, failed, t }: { call: CallVoice | undefined; failed: boolean; t: Translate }) {
  if (!call?.urls.length) return null;
  // With a visitor on the line, only the agent is heard.
  const whose = call.turns.some((s) => s.visitor) ? "voice.agent" : "voice.whose";
  return <p role={failed ? "status" : "note"} className={css.note}>{t(failed ? "voice.failed" : whose)}</p>;
}
