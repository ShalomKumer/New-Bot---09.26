import { describe, expect, it } from 'vitest';
import { splitAddresses } from './guideAddresses.js';

describe('splitAddresses', () => {
  it('leaves a paragraph with no address as one piece of text', () => {
    expect(splitAddresses('שורה ראשונה\nשורה שנייה')).toEqual([
      { kind: 'text', text: 'שורה ראשונה\nשורה שנייה' },
    ]);
  });

  it('takes an address that stands alone on its line out of the text, and keeps the text around it', () => {
    expect(splitAddresses('מקלידים את הכתובת של האתר:\n63.180.152.222\nולוחצים:')).toEqual([
      { kind: 'text', text: 'מקלידים את הכתובת של האתר:' },
      { kind: 'address', value: '63.180.152.222' },
      { kind: 'text', text: 'ולוחצים:' },
    ]);
  });

  it('is one address when the paragraph is only that', () => {
    expect(splitAddresses('63.180.152.222')).toEqual([
      { kind: 'address', value: '63.180.152.222' },
    ]);
  });

  it('does not count the spaces around an address, and copies the address alone', () => {
    expect(splitAddresses('  63.180.152.222  ')).toEqual([
      { kind: 'address', value: '63.180.152.222' },
    ]);
  });

  it('finds every address, each on its own line', () => {
    expect(splitAddresses('הראשונה:\n10.0.0.1\nוהשנייה:\n10.0.0.2')).toEqual([
      { kind: 'text', text: 'הראשונה:' },
      { kind: 'address', value: '10.0.0.1' },
      { kind: 'text', text: 'והשנייה:' },
      { kind: 'address', value: '10.0.0.2' },
    ]);
  });

  it('reads lines that end with a carriage return', () => {
    expect(splitAddresses('א\r\n1.2.3.4\r\nב')).toEqual([
      { kind: 'text', text: 'א' },
      { kind: 'address', value: '1.2.3.4' },
      { kind: 'text', text: 'ב' },
    ]);
  });

  it('does not make a button of an address inside a sentence', () => {
    expect(splitAddresses('הכתובת 63.180.152.222 נמצאת כאן')).toEqual([
      { kind: 'text', text: 'הכתובת 63.180.152.222 נמצאת כאן' },
    ]);
  });

  it.each([
    ['an octet over 255', '256.1.1.1'],
    ['an octet far over 255', '999.1.1.1'],
    ['three octets', '1.2.3'],
    ['five octets', '1.2.3.4.5'],
    ['a leading zero', '01.2.3.4'],
    ['a port', '1.2.3.4:8080'],
    ['a trailing colon', '1.2.3.4:'],
    ['a trailing dot', '1.2.3.4.'],
    ['letters', '1.2.3.a'],
  ])('does not take %s for an address', (_name, line) => {
    expect(splitAddresses(`לפני\n${line}\nאחרי`)).toEqual([
      { kind: 'text', text: `לפני\n${line}\nאחרי` },
    ]);
  });

  it('takes the boundary octets: 0 and 255 are addresses', () => {
    expect(splitAddresses('0.0.0.0')).toEqual([{ kind: 'address', value: '0.0.0.0' }]);
    expect(splitAddresses('255.255.255.255')).toEqual([
      { kind: 'address', value: '255.255.255.255' },
    ]);
  });

  it('keeps an empty line between two pieces of text', () => {
    expect(splitAddresses('א\n\nב\n1.2.3.4')).toEqual([
      { kind: 'text', text: 'א\n\nב' },
      { kind: 'address', value: '1.2.3.4' },
    ]);
  });
});
