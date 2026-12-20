import type { ReviewEnv } from "./types.js";

// First match wins: Edge, Opera and Samsung Internet also say "Chrome", and
// Chrome also says "Safari".
const BROWSERS: [string, RegExp][] = [
  ["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ["Opera", /\bOPR\/(\d+)/],
  ["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
  ["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
  ["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
  ["Safari", /\bVersion\/(\d+(?:\.\d+)?).*\bSafari\//],
];

// No versions: OSes freeze theirs in the UA (iOS 26 Safari says OS 18_6).
const SYSTEMS: [string, RegExp][] = [
  ["Android", /\bAndroid\b/],
  ["iOS", /\b(?:iPhone|iPad|iPod)\b/],
  ["Windows", /\bWindows NT\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["macOS", /\bMac OS X\b/],
  ["Linux", /\bLinux\b/],
];

function firstMatch(table: [string, RegExp][], ua: string): string | null {
  for (const [name, pattern] of table) {
    const m = pattern.exec(ua);
    if (m) return m[1] ? `${name} ${m[1]}` : name;
  }
  return null;
}

/**
 * Browser and OS names from a user-agent string. Pure. Either is null when the
 * string is not recognised.
 */
export function describeUserAgent(ua: string | null | undefined): {
  browser: string | null;
  os: string | null;
} {
  const text = String(ua ?? "");
  return {
    browser: firstMatch(BROWSERS, text),
    os: firstMatch(SYSTEMS, text),
  };
}

/** The parts of a window that readEnv() reads; any of them may be missing. */
export interface EnvSource {
  navigator?: { userAgent?: string };
  devicePixelRatio?: number;
  matchMedia?: (query: string) => { matches: boolean };
}

/** The environment of `win` right now, in the shape stored on a thread. */
export function readEnv(win: EnvSource): ReviewEnv {
  const ua = String(win.navigator?.userAgent ?? "");
  const dark = win.matchMedia?.("(prefers-color-scheme: dark)").matches;
  return {
    ...describeUserAgent(ua),
    ua,
    dpr: Math.round((win.devicePixelRatio || 1) * 100) / 100,
    scheme: dark ? "dark" : "light",
  };
}
