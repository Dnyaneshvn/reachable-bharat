import { describe, expect, test } from "vitest";
import { LOOKS, lookOf } from "./glow.ts";

describe("lookOf", () => {
  test.each(["clean", "medium", "today"] as const)("%s", (name) => expect(lookOf(name)).toBe(LOOKS[name]));
  test("ignores case and spaces", () => expect(lookOf(" Medium ")).toBe(LOOKS.medium));
  test.each([undefined, "", "foggy", "toString", "__proto__"])("clean for %s", (name) => expect(lookOf(name)).toBe(LOOKS.clean));
});
