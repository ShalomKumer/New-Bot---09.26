import { describe, expect, it } from 'vitest';
import { signQuery } from './sign.js';

// Published, throwaway example values from Binance's own documentation
// (testnet/web-socket-api.md, "SIGNED request example (HMAC SHA256)").
const DOC_SECRET = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
const DOC_PAYLOAD =
  'apiKey=vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A&price=52000.00&quantity=0.01000000&recvWindow=100&side=SELL&symbol=BTCUSDT&timeInForce=GTC&timestamp=1645423376532&type=LIMIT';
const DOC_SIGNATURE = 'aa1b5712c094bc4e57c05a1a5c1fd8d88dcd628338ea863fec7b88e59fe2db24';

describe('signQuery', () => {
  it("matches the signature in Binance's documentation", () => {
    expect(signQuery(DOC_PAYLOAD, DOC_SECRET)).toBe(DOC_SIGNATURE);
  });

  it("signs the UTF-8 bytes, as Binance's non-ASCII example does", () => {
    const payload =
      'apiKey=vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A&price=0.10000000&quantity=1.00000000&recvWindow=5000&side=BUY&symbol=１２３４５６&timeInForce=GTC&timestamp=1645423376532&type=LIMIT';
    expect(signQuery(payload, DOC_SECRET)).toBe(
      'b33892ae8e687c939f4468c6268ddd4c40ac1af18ad19a064864c47bae0752cd',
    );
  });

  it('changes when the secret changes, even by one character', () => {
    expect(signQuery(DOC_PAYLOAD, `${DOC_SECRET}x`)).not.toBe(DOC_SIGNATURE);
    expect(signQuery(DOC_PAYLOAD, DOC_SECRET.toLowerCase())).not.toBe(DOC_SIGNATURE);
  });

  it('changes when the payload changes, even by one character', () => {
    expect(signQuery(`${DOC_PAYLOAD}&x=1`, DOC_SECRET)).not.toBe(DOC_SIGNATURE);
    expect(signQuery(DOC_PAYLOAD.replace('SELL', 'BUY'), DOC_SECRET)).not.toBe(DOC_SIGNATURE);
  });

  it('is lowercase hex of 32 bytes', () => {
    expect(signQuery('a=1', 's')).toMatch(/^[0-9a-f]{64}$/);
  });
});
