import { describe, expect, test } from "vitest";
import { describeUserAgent, readEnv } from "../src/runtime/env.js";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("describeUserAgent()", () => {
  const cases = [
    [`${MAC} Chrome/143.0.0.0 Safari/537.36`, "Chrome 143", "macOS"],
    [
      `${MAC} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`,
      "Edge 143",
      "macOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 OPR/126.0.0.0",
      "Opera 126",
      "Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
      "Safari 26.1",
      "macOS",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0",
      "Firefox 146",
      "Linux",
    ],
    [
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
      "Chrome 143",
      "Android",
    ],
    // Safari on iOS 26 keeps saying "OS 18_6": the OS token is frozen.
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
      "Safari 26.1",
      "iOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1",
      "Chrome 143",
      "iOS",
    ],
    [
      "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
      "Chrome 143",
      "ChromeOS",
    ],
  ];
  for (const [ua, browser, os] of cases) {
    test(`${browser} on ${os}`, () => {
      expect(describeUserAgent(ua)).toStrictEqual({ browser, os });
    });
  }

  test("gives null for what it does not recognise", () => {
    expect(describeUserAgent("curl/8.7.1")).toStrictEqual({
      browser: null,
      os: null,
    });
    expect(describeUserAgent(undefined)).toStrictEqual({
      browser: null,
      os: null,
    });
  });
});

describe("readEnv()", () => {
  const win = (over = {}) => ({
    navigator: { userAgent: `${MAC} Chrome/143.0.0.0 Safari/537.36` },
    devicePixelRatio: 1.7999999523162842,
    matchMedia: (query: string) => ({
      matches: query === "(prefers-color-scheme: dark)",
    }),
    ...over,
  });

  test("reads the browser, pixel ratio and color scheme", () => {
    expect(readEnv(win())).toStrictEqual({
      browser: "Chrome 143",
      os: "macOS",
      ua: `${MAC} Chrome/143.0.0.0 Safari/537.36`,
      dpr: 1.8,
      scheme: "dark",
    });
  });

  test("falls back when the window has little to say", () => {
    expect(
      readEnv({ navigator: {}, matchMedia: () => ({ matches: false }) }),
    ).toStrictEqual({
      browser: null,
      os: null,
      ua: "",
      dpr: 1,
      scheme: "light",
    });
    expect(readEnv({}).scheme).toBe("light");
  });
});
