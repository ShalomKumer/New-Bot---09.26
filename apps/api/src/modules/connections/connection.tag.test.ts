import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createAccountTagger } from './connection.tag.js';

const KEY = Buffer.alloc(32, 7);
const ID = new Types.ObjectId();
const account = (overrides: Record<string, string> = {}) => ({
  exchange: 'binance',
  network: 'testnet',
  exchangeUid: '354937868',
  ...overrides,
});
const tag = (overrides: Record<string, string> = {}, key = KEY, id: Types.ObjectId = ID): string =>
  createAccountTagger(key)({ _id: id, account: account(overrides) } as never);

describe('the tag of an account', () => {
  it('is 32 hexadecimal characters, and the same for the same account every time', () => {
    expect(tag()).toMatch(/^[0-9a-f]{32}$/);
    expect(tag()).toBe(tag());
  });

  it('tells apart the bot, the exchange, the network and the exchange’s own id', () => {
    const tags = new Set([
      tag(),
      tag({}, KEY, new Types.ObjectId()),
      tag({ exchange: 'bybit' }),
      tag({ network: 'mainnet' }),
      tag({ exchangeUid: '354937869' }),
    ]);

    expect(tags.size).toBe(5);
  });

  it('is not the plain hash of what it names: whoever holds a tag cannot find the exchange’s id by trying the numbers, without the key of the site', () => {
    const plain = createHash('sha256')
      .update(`${ID.toString()}:binance:testnet:354937868`)
      .digest('hex')
      .slice(0, 32);
    const oldPlain = createHash('sha256')
      .update(`${ID.toString()}:binance:354937868`)
      .digest('hex')
      .slice(0, 32);

    expect(tag()).not.toBe(plain);
    expect(tag()).not.toBe(oldPlain);
  });

  it('is another tag under another key of the site', () => {
    expect(tag({}, Buffer.alloc(32, 8))).not.toBe(tag());
  });

  it('cannot be made to collide by choosing the values: the id is put in as a list, not as text with a separator', () => {
    expect(tag({ exchange: 'binance:testnet', network: 'x' })).not.toBe(
      tag({ exchange: 'binance', network: 'testnet:x' }),
    );
    expect(tag({ exchangeUid: '1:2' })).not.toBe(tag({ network: 'testnet:1', exchangeUid: '2' }));
  });

  it('does not depend on the key of the account (replacing a key is not moving the bot)', () => {
    const connection = { _id: ID, account: account() };
    const tagger = createAccountTagger(KEY);

    expect(
      tagger({ ...connection, account: { ...connection.account, apiKeyEncrypted: 'x' } } as never),
    ).toBe(tagger(connection as never));
  });
});
