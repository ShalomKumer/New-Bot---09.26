/**
 * What a person needs to recognise a sign-in in their list: which browser, on which system. Read from the
 * `User-Agent` we stored when the session was issued - a hint the client wrote about itself, so it is only
 * ever shown back as a label (two short fixed names), never the raw text, and never used to decide anything.
 * `null` where nothing is recognised.
 */
export interface DeviceLabel {
  readonly browser: string | null;
  readonly os: string | null;
}

/** First match wins, so the order matters: Edge, Opera and Samsung all say "Chrome" too, Chrome says "Safari". */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:Edg|EdgA|EdgiOS|Edge)\//, 'Edge'],
  [/\b(?:OPR|OPiOS)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bSafari\//, 'Safari'],
];

/** Mobile systems first: an iPhone's agent says "like Mac OS X" and an Android's says "Linux". */
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

const firstMatch = (table: readonly (readonly [RegExp, string])[], text: string): string | null => {
  for (const [pattern, name] of table) {
    if (pattern.test(text)) return name;
  }
  return null;
};

export const describeDevice = (userAgent: string | null | undefined): DeviceLabel => {
  if (typeof userAgent !== 'string' || userAgent.length === 0) return { browser: null, os: null };
  const browser = firstMatch(BROWSERS, userAgent);
  const os = firstMatch(SYSTEMS, userAgent);
  // An iPad's Safari (iPadOS 13 and later) says it is a Mac, word for word: the two cannot be told apart. Say so,
  // or a person looking at their own iPad sees a "Mac" they do not own. Other browsers on an iPad name themselves
  // (CriOS, FxiOS, ...) and are read as iOS above.
  return { browser, os: os === 'macOS' && browser === 'Safari' ? 'macOS / iPadOS' : os };
};
