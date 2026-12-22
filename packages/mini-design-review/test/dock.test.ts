import { describe, expect, test } from "vitest";
import { nearestSlot, parseSlot } from "../src/runtime/dock.js";

describe("nearestSlot()", () => {
  const cases = [
    [50, 40, "top-left"],
    [600, 40, "top"],
    [1150, 40, "top-right"],
    [50, 760, "bottom-left"],
    [600, 760, "bottom"],
    [1150, 760, "bottom-right"],
    [600, 401, "bottom"],
    [600, 399, "top"],
  ] as const;
  test.each(cases)("(%i, %i) in 1200×800 → %s", (x, y, slot) => {
    expect(nearestSlot(x, y, 1200, 800)).toBe(slot);
  });
});

describe("parseSlot()", () => {
  test("keeps a known slot", () => {
    expect(parseSlot("top-right")).toBe("top-right");
  });
  test.each([null, "", "left", 3, "bottom "])(
    "falls back to bottom for %j",
    (value) => {
      expect(parseSlot(value)).toBe("bottom");
    },
  );
});
