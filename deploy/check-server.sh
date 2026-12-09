#!/usr/bin/env bash
# Step zero of a new server (docs/deploy.md): what must be true of the machine before anything is built on it. Needs bash and curl only.
# It prints facts and a verdict per line; nothing is changed. Run it on the server.
set -u

failed=0
say() { printf '%-9s %s\n' "$1" "$2"; }

echo "== The address Binance and TradingView see this machine as"
address="$(curl -4 -fsS --max-time 10 https://api.ipify.org 2>/dev/null || true)"
if [ -n "$address" ]; then
  say "info" "outgoing IPv4: $address (this is the address a real exchange key is allowlisted to: keep it, never release it)"
else
  say "FAIL" "no outgoing IPv4 answer"
  failed=1
fi

echo "== The exchange"
# The clock is read around this very request: the exchange answered somewhere between the two readings, so the middle of them is the
# fair time to compare with (a reading taken after the other requests below would add the time of all of them).
before_ms="$(date +%s%3N)"
testnet_body="$(curl -sS --max-time 10 -w '\n%{http_code}' https://testnet.binance.vision/api/v3/time 2>/dev/null || true)"
after_ms="$(date +%s%3N)"
testnet_code="$(printf '%s' "$testnet_body" | tail -n 1)"
if [ "$testnet_code" = "200" ]; then
  say "ok" "testnet answers (200)"
else
  say "FAIL" "testnet does not answer from here (HTTP ${testnet_code:-none}); a 451 means this address is refused by location"
  failed=1
fi
mainnet_code="$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' https://api.binance.com/api/v3/time 2>/dev/null || true)"
case "$mainnet_code" in
  200) say "ok" "the real exchange answers (200): the owner's account can be used from here" ;;
  451) say "WARN" "the real exchange refuses this address by location (451): choose another place before the real exchange branch" ;;
  *) say "WARN" "the real exchange answered HTTP ${mainnet_code:-none}" ;;
esac

echo "== The clock (a signed request is refused when the clocks differ by more than a few seconds)"
server_time="$(printf '%s' "$testnet_body" | sed -n 's/.*"serverTime":\([0-9]*\).*/\1/p' | head -n 1)"
if [ -n "$server_time" ]; then
  middle_ms=$(( (before_ms + after_ms) / 2 ))
  skew=$(( middle_ms - server_time ))
  skew=${skew#-}
  if [ "$skew" -le 1000 ]; then
    say "ok" "difference from the exchange's clock: ${skew} ms"
  else
    say "FAIL" "difference from the exchange's clock: ${skew} ms (over a second: fix the time service first)"
    failed=1
  fi
else
  say "WARN" "could not read the exchange's time"
fi

echo "== The tools"
for tool in docker git curl; do
  if command -v "$tool" >/dev/null 2>&1; then say "ok" "$tool"; else say "FAIL" "$tool is not installed"; failed=1; fi
done
if docker compose version >/dev/null 2>&1; then say "ok" "docker compose"; else say "FAIL" "docker compose is not installed"; failed=1; fi

echo "== The firewall (only 22, 80 and 443 should be open to the world)"
if command -v ufw >/dev/null 2>&1; then
  # `ufw status` answers only to root and says so with an ERROR line, on a machine that is ready. As another user it is asked through sudo,
  # told not to prompt, so this never waits for a password; when that is not possible either, the person is told what to run.
  if [ "$(id -u)" -eq 0 ]; then
    rules="$(ufw status 2>&1)" || rules=""
  else
    rules="$(sudo -n ufw status 2>&1)" || rules=""
  fi
  case "$rules" in
    "" | ERROR*) say "info" "ufw gave no answer here (it answers only to root): run 'sudo ufw status' yourself (on Lightsail the provider's own firewall is the one that counts)" ;;
    *) printf '%s\n' "$rules" | sed 's/^/          /' ;;
  esac
else
  say "info" "ufw is not installed: check the provider's own firewall (docs/deploy.md)"
fi

if [ "$failed" -eq 0 ]; then echo "== Ready for the next step"; else echo "== Not ready: fix the lines marked FAIL" >&2; fi
exit "$failed"
