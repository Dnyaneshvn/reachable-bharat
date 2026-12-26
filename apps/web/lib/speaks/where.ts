/** Where on the map behind the greetings each language's phone rings. Pure. */
import type { UiLang } from "@/lib/i18n/index.ts";
import type { Speaks } from "./index.ts";

export interface Place { lng: number; lat: number; /** Pixels to a degree, on a screen 1440 wide. */ zoom: number; name?: Record<UiLang, string> }

/** The Marathi one is where the flight on the first screen landed. English is the whole country. */
export const PLACES: Record<Speaks, Place> = {
  mr: { lng: 74.43, lat: 17.99, zoom: 74, name: { en: "Phaltan", mr: "फलटण", hi: "फलटण" } },
  hi: { lng: 80.95, lat: 26.85, zoom: 50, name: { en: "Lucknow", mr: "लखनऊ", hi: "लखनऊ" } },
  ta: { lng: 80.27, lat: 13.08, zoom: 76, name: { en: "Chennai", mr: "चेन्नई", hi: "चेन्नई" } },
  te: { lng: 78.49, lat: 17.39, zoom: 68, name: { en: "Hyderabad", mr: "हैदराबाद", hi: "हैदराबाद" } },
  kn: { lng: 77.59, lat: 12.97, zoom: 74, name: { en: "Bengaluru", mr: "बेंगळुरू", hi: "बेंगलुरु" } },
  bn: { lng: 88.36, lat: 22.57, zoom: 72, name: { en: "Kolkata", mr: "कोलकाता", hi: "कोलकाता" } },
  en: { lng: 79.09, lat: 21.15, zoom: 25 },
};

/**
 * The greetings in the order they come round. It sets out from Phaltan, where the flight on the first screen landed, and ends
 * with the whole country and English: that is the one for a reader who goes past without choosing.
 */
export const WHEEL: readonly Speaks[] = ["mr", "hi", "ta", "te", "kn", "bn", "en"];

/** The languages in the order of the mask's channels (scripts/bake-speech.py). */
export const REGIONS = ["mr", "hi", "ta", "te", "kn", "bn"] as const;

/** What the map shows with the wheel turned this far: the point under the ringing phone, and how lit each language's land is. */
export function view(wheel: readonly Speaks[], turn: number): Place & { lit: number[] } {
  const at = Math.min(wheel.length - 1, Math.max(0, turn));
  const i = Math.min(wheel.length - 2, Math.floor(at));
  const [a, b, k] = [PLACES[wheel[i]!], PLACES[wheel[i + 1]!], at - i];
  const mix = (p: number, q: number) => p + (q - p) * k;
  // It draws back between two places, more for a longer way, so that both are in sight.
  const back = 1 - Math.min(0.42, Math.hypot(a.lng - b.lng, a.lat - b.lat) * 0.035) * Math.sin(k * Math.PI);
  return {
    lng: mix(a.lng, b.lng), lat: mix(a.lat, b.lat), zoom: mix(a.zoom, b.zoom) * back,
    lit: REGIONS.map((l) => Math.max(0, 1 - Math.abs(at - wheel.indexOf(l)) * 1.3, 1 - Math.abs(at - wheel.indexOf("en")) * 1.3)),
  };
}
