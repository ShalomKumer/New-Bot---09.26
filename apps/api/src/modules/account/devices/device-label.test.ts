import { describe, expect, it } from 'vitest';
import { describeDevice } from './device-label.js';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/126.0.0.0`;
const OPERA_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 OPR/111.0.0.0';
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const SAMSUNG_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';
const CHROME_OS =
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

describe('describeDevice', () => {
  it.each([
    ['Chrome on Windows', CHROME_WINDOWS, 'Chrome', 'Windows'],
    ['Edge, which also says Chrome', EDGE_WINDOWS, 'Edge', 'Windows'],
    ['Opera, which also says Chrome', OPERA_MAC, 'Opera', 'macOS'],
    ['Safari on a Mac - or an iPad, which says the same', SAFARI_MAC, 'Safari', 'macOS / iPadOS'],
    ['Chrome on a Mac, which an iPad does not say', CHROME_MAC, 'Chrome', 'macOS'],
    ['Safari on an iPhone, which also says Mac OS X', SAFARI_IPHONE, 'Safari', 'iOS'],
    ['Chrome on an iPhone', CHROME_IPHONE, 'Chrome', 'iOS'],
    ['Firefox on Linux', FIREFOX_LINUX, 'Firefox', 'Linux'],
    ['Chrome on Android, which also says Linux', CHROME_ANDROID, 'Chrome', 'Android'],
    ['Samsung Internet, which also says Chrome', SAMSUNG_ANDROID, 'Samsung Internet', 'Android'],
    ['Chrome on ChromeOS', CHROME_OS, 'Chrome', 'ChromeOS'],
  ])('reads %s', (_label, userAgent, browser, os) => {
    expect(describeDevice(userAgent)).toEqual({ browser, os });
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty string', ''],
    ['a client that is not a browser', 'curl/8.4.0'],
    ['text with no known name', 'whatever 1.0'],
  ])('gives nothing for %s', (_label, userAgent) => {
    expect(describeDevice(userAgent)).toEqual({ browser: null, os: null });
  });

  it('never repeats what the client wrote', () => {
    const label = describeDevice(`<script>alert(1)</script> ${CHROME_WINDOWS}`);
    expect(JSON.stringify(label)).not.toContain('script');
    expect(label).toEqual({ browser: 'Chrome', os: 'Windows' });
  });
});
