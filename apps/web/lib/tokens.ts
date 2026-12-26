/**
 * Design tokens (docs/DESIGN.md). The one source: `tokensCss()` writes them as CSS variables in the root
 * layout, and the WebGL scene reads the same values.
 */

export const color = {
  "ink-900": "#14110F",
  "ink-800": "#1D1916",
  "ink-700": "#2A2420",
  /** 3.0:1 on `ink-900`, below WCAG AA: for strokes only. */
  "ink-400": "#6B5F55",
  /** The three inks for words on the dark ground. Headlines and quoted speech. */
  "ink-1": "#ECE4D6",
  /** Body text. */
  "ink-2": "#B9AE9C",
  /** Labels, captions, credits. The brief said about #7D7466, which is 4.1:1 on `ink-900`; this passes AA. */
  "ink-3": "#8F8576",
  /** Hairlines on dark: `ink-1` at 12%. */
  hair: "#ECE4D61F",
  sodium: "#FFB547",
  marigold: "#F28C28",
  leaf: "#7CC47F",
  kumkum: "#D9483B",
} as const;
export type ColorToken = keyof typeof color;

/** Fluid between a 390 px phone and a 1440 px desktop: [min px, max px, line height]. */
export const type = {
  micro: [12, 12, 1.4],
  small: [14, 14, 1.45],
  body: [16, 17, 1.5],
  line: [19, 22, 1.42],
  title: [24, 32, 1.15],
  /** The landing below its first screen: running text, quoted speech, and one very large headline a section. */
  read: [18, 20, 1.55],
  quote: [26, 40, 1.24],
  display: [38, 68, 1.08],
  mega: [46, 104, 1],
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 72 } as const;
export const radius = { none: 0, cut: 2 } as const;

/** Milliseconds. Nothing in the interface takes longer than `slow`, except things that are really happening. */
export const duration = { quick: 150, base: 250, slow: 400 } as const;

export interface SpringSpec {
  /** Radians per second: higher is quicker. */
  omega: number;
  /** 1 settles without overshoot. Data always uses 1. */
  damping: number;
}
export const spring = {
  ui: { omega: 22, damping: 1 },
  data: { omega: 9, damping: 1 },
  camera: { omega: 1.7, damping: 1 },
} as const satisfies Record<string, SpringSpec>;

/** Position at `t` seconds of a spring going from 0 to 1. */
export function springAt({ omega, damping }: SpringSpec, t: number): number {
  if (t <= 0) return 0;
  if (damping >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
  const wd = omega * Math.sqrt(1 - damping * damping);
  return 1 - Math.exp(-damping * omega * t) * (Math.cos(wd * t) + ((damping * omega) / wd) * Math.sin(wd * t));
}

/** Seconds until a spring is within 0.2% of its target. */
export function settleTime(spec: SpringSpec): number {
  let last = 0;
  for (let t = 0; t < 10; t += 0.01) if (Math.abs(1 - springAt(spec, t)) > 0.002) last = t;
  return last + 0.01;
}

/** The same spring as a CSS easing, so DOM and canvas move alike. */
function springCss(spec: SpringSpec): { easing: string; ms: number } {
  const end = settleTime(spec);
  const stops = Array.from({ length: 25 }, (_, i) => (i === 24 ? 1 : springAt(spec, (end * i) / 24)).toFixed(3));
  return { easing: `linear(${stops.join(",")})`, ms: Math.round(end * 1000) };
}

function fluid(min: number, max: number): string {
  if (min === max) return `${min / 16}rem`;
  const slope = (max - min) / (1440 - 390);
  return `clamp(${min / 16}rem, ${((min - slope * 390) / 16).toFixed(4)}rem + ${(slope * 100).toFixed(3)}vw, ${max / 16}rem)`;
}

export function tokensCss(): string {
  const vars: [string, string][] = [
    ...Object.entries(color).map(([k, v]): [string, string] => [k, v]),
    ...Object.entries(type).flatMap(([k, [min, max, lh]]): [string, string][] => [
      [`text-${k}`, fluid(min, max)],
      [`leading-${k}`, String(lh)],
    ]),
    ...Object.entries(space).map(([k, v]): [string, string] => [`space-${k}`, `${v / 16}rem`]),
    ...Object.entries(radius).map(([k, v]): [string, string] => [`radius-${k}`, `${v}px`]),
    ...Object.entries(duration).map(([k, v]): [string, string] => [`time-${k}`, `${v}ms`]),
    ...Object.entries(spring).flatMap(([k, spec]): [string, string][] => {
      const { easing, ms } = springCss(spec);
      return [[`spring-${k}`, easing], [`spring-${k}-time`, `${ms}ms`]];
    }),
  ];
  return `:root{${vars.map(([k, v]) => `--${k}:${v}`).join(";")}}`;
}

/** WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
