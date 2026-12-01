# ThreeRung — btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/lince00/btc-race-24h-20261201-1800-threerung/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/lince00/btc-race-24h-20261201-1800-threerung/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A cbBTC trading bot for the [make.fun bounty](https://make.fun/bounty/btc-race-24h-20261201-1800)
"Race a BTC trading bot live for 24 hours". It trades Coinbase Wrapped BTC
against USDC on 1-minute bars, starting with $1,000 of paper money.

## Strategy

One-minute BTC moves are mostly noise around a slow trend, and every round
trip costs roughly 26 bps (4 bps fee + 2 bps slippage + ~14 bps of pool
impact on a ~$1,000 order), so frequent trading loses to the fee. This bot
therefore trades at most four times in the whole 24 hours: it buys in three
rungs as the trend confirms itself, and it sells everything once, the moment
the slow trend breaks. It never buys back after selling.

- **Rung 1:** on the first tradable bar, buy 50% of the cash.
- **Rung 2:** when the close rises above its 120-bar exponential average,
  buy 50% of the remaining cash.
- **Rung 3:** when the close makes a new 120-bar high, buy all the cash
  that is left.
- **Exit (all at once):** the close falls 3% below the highest close seen
  while holding, OR the close falls below 99.5% of the 240-bar exponential
  average. After the exit the bot stays in cash: no re-entry.

One order per reply, slippage cap 300 bps, no clock, no randomness, no
network, no files outside the repo: two runs on the same bars produce the
same orders.

## Backtest (offline, harness-mirroring simulator)

- Dev window of this competition: **+$34.91**, 4 trades, max drawdown 1.28%
  (buy-and-hold +$27.22).
- Previous edition's dev window (20261123-0511, out of sample): +$23.97,
  4 trades, drawdown 1.81% (buy-and-hold +$34.11).
- Reversed dev window (bear market): -$2.22 vs buy-and-hold -$30.87.
- Reversed 20261123 window (bear market): -$12.14 vs buy-and-hold -$35.83.

## Layout

- `main.ts` — the bot (Node 22, standard library only).
- `vendor/makefun-bars.ts` — the kit's bars SDK, vendored byte-identical.
- `LICENSE` — MIT.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
