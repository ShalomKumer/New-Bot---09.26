import { createHmac } from 'node:crypto';

/**
 * Binance signs a request by HMAC-SHA256 over the exact query string, keyed with the API secret,
 * hex-encoded (https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md).
 */
export const signQuery = (query: string, apiSecret: string): string =>
  createHmac('sha256', apiSecret).update(query, 'utf8').digest('hex');
