/** The question a search stops for, in words. */
import { coverage, type ProposalState, type RunState } from "@reachable/run";
import { townName, translator, type UiLang } from "@/lib/i18n/index.ts";

/** The same question from the facts in the run, for readers who don't read the buyer's language. */
function fromFacts(state: RunState, open: ProposalState, lang: UiLang) {
  if (!open.to_area) return open.message;
  const say = translator(lang);
  const from = townName(state.brief?.area.name ?? "", lang);
  const { tried, reached } = coverage(state);
  return [
    reached > 0 && say.count("gate.no", reached, { from }),
    tried > reached && say.count("gate.unreached", tried - reached),
    say.count("gate.ask", open.new_leads ?? 0, { to: townName(open.to_area.name, lang) }),
  ].filter(Boolean).join(" ");
}

/** For a reader of `lang`, and in English. */
export function question(state: RunState, open: ProposalState, lang: UiLang) {
  const english = open.message_en ?? fromFacts(state, open, "en");
  const buyer = state.started?.buyer_lang.slice(0, 2);
  return { mine: lang === buyer ? open.message : lang === "en" ? english : fromFacts(state, open, lang), english, buyer };
}
