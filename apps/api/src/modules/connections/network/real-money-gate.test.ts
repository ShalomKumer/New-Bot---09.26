import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createRealMoneyGate } from './real-money-gate.js';

const OWNER = new Types.ObjectId();

describe('the owner of real money', () => {
  it('is the one account the server names, whether it is asked about with the id or the id as text', () => {
    const gate = createRealMoneyGate({ ownerId: OWNER.toString() });

    expect(gate.isOwner(OWNER)).toBe(true);
    expect(gate.isOwner(OWNER.toString())).toBe(true);
    expect(gate.isOwner(OWNER.toString().toUpperCase())).toBe(true);
  });

  it('is nobody else', () => {
    const gate = createRealMoneyGate({ ownerId: OWNER.toString() });

    expect(gate.isOwner(new Types.ObjectId())).toBe(false);
    expect(gate.isOwner('')).toBe(false);
    expect(gate.isOwner(`${OWNER.toString()}0`)).toBe(false);
    expect(gate.isOwner(OWNER.toString().slice(1))).toBe(false);
  });

  it('is nobody while the server names none - the kill switch - not even an id that looks like nothing', () => {
    const gate = createRealMoneyGate({ ownerId: undefined });

    expect(gate.isOwner(OWNER)).toBe(false);
    expect(gate.isOwner('')).toBe(false);
    expect(gate.isOwner('undefined')).toBe(false);
  });
});
