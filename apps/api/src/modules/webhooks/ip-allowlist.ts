import { isIPv4, isIPv6 } from 'node:net';
import type { RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { WebhookRefusal } from './webhook-refusal.js';

/** An address as the allowlist compares it: lower case, and an IPv4 address that arrived in IPv6 form (`::ffff:1.2.3.4`) as plain IPv4. */
export const normalizeIp = (ip: string): string => ip.toLowerCase().replace(/^::ffff:/, '');

/** The set of addresses alerts may come from, from the environment. Empty means the check is off (development and tests only). */
export const allowedWebhookIps = (env: Env): ReadonlySet<string> =>
  new Set((env.TRADINGVIEW_WEBHOOK_IPS ?? []).map(normalizeIp));

/** Whether a request comes from one of the allowed addresses. With an empty set nobody is "an allowed address". */
export const isAllowlistedIp = (allowed: ReadonlySet<string>, ip: string | undefined): boolean =>
  ip !== undefined && allowed.has(normalizeIp(ip));

/**
 * What a limit counts a caller as: an IPv4 address as it is, an IPv6 address as its /64 network (the smallest piece an ISP hands a
 * customer), so a client with a whole network cannot start a new count with each address in it.
 */
export const subnetKeyOf = (ip: string | undefined): string => {
  if (ip === undefined) return 'unknown';
  const address = normalizeIp(ip);
  if (isIPv4(address) || !isIPv6(address)) return address;
  const [head = '', tail = ''] = address.split('::');
  const before = head === '' ? [] : head.split(':');
  const after = tail === '' ? [] : tail.split(':');
  const gap = address.includes('::')
    ? Array<string>(8 - before.length - after.length).fill('0')
    : [];
  const groups = [...before, ...gap, ...after].map((group) => group.padStart(4, '0'));
  return `${groups.slice(0, 4).join(':')}::/64`;
};

/**
 * Refuses a request from an address that is not on the list, before its body is read. With no list the check
 * is off. It reads `req.ip`, which is right only while `trust proxy` equals the real number of proxies in front of
 * the API: production reads that number from `TRUST_PROXY_HOPS` and refuses to start without it (the deploy checks it is true).
 */
export const createIpAllowlist =
  (allowed: ReadonlySet<string>): RequestHandler =>
  (req, _res, next) => {
    if (allowed.size === 0 || isAllowlistedIp(allowed, req.ip)) {
      next();
      return;
    }
    next(new WebhookRefusal('ip_not_allowed'));
  };
