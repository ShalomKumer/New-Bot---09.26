import 'dotenv/config';
import {
  assertNotProduction,
  buildSenderAlert,
  parseSenderArgs,
  resolveWebhookUrl,
  SenderError,
} from './signal-sender.js';

/**
 * Sends one TradingView-shaped alert to this machine's webhook, so the engine can be tried against the Binance testnet
 * without TradingView (real TradingView connects in stage 7, when the server is hosted). The secret is read from the
 * environment, never from an argument (arguments stay in the shell's history), and the script sends only to this machine
 * and never runs in production.
 *
 *   SIGNAL_SECRET=<the strategy's secret> pnpm signal:send -- --key <key> --action buy --ticker ADAUSDT --price 0.45
 */
const main = async (): Promise<void> => {
  assertNotProduction(process.env['NODE_ENV']);
  const options = parseSenderArgs(process.argv.slice(2));
  const url = resolveWebhookUrl(options.url, process.env['PORT']);
  const alert = buildSenderAlert(options, process.env['SIGNAL_SECRET'], new Date());

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alert),
  });
  // Only the status and the server's own answer are printed - never the alert, which holds the secret.
  console.warn(`${String(response.status)} ${await response.text()}`);
  if (!response.ok) process.exitCode = 1;
};

main().catch((error: unknown) => {
  console.error(error instanceof SenderError ? error.message : 'The alert could not be sent.');
  process.exitCode = 1;
});
