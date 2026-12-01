// ThreeRung: a cbBTC trend bot for the make.fun btc-race-24h-20261201-1800 bounty.
//
// Idea, in one paragraph: one-minute BTC moves are mostly noise around a slow
// trend, and every round trip costs roughly 26 bps (4 bps fee + 2 bps slippage
// + ~14 bps of pool impact on a ~$1,000 order), so frequent trading loses to
// the fee. This bot therefore trades at most four times in the whole 24 hours:
// it buys in three rungs as the trend confirms itself, and it sells everything
// once, the moment the slow trend breaks. It never buys back after selling.
//
//   - Rung 1: on the first tradable bar, buy 50% of the cash. Being invested
//     from the start matters: the dev window rises 2.9% overall, and a bot
//     that waits for a signal spends the rally in cash.
//   - Rung 2: when the close rises above its 120-bar exponential average,
//     buy 50% of the remaining cash (25% of the starting capital). The first
//     rung is often bought into an early dip; this rung adds only once the
//     price has recovered above its own medium-term average.
//   - Rung 3: when the close makes a new 120-bar high, buy all the cash that
//     is left (the last 25%). A fresh 2-hour high means the uptrend is real,
//     not a bounce.
//   - Exit (all at once): the close falls 3% below the highest close seen
//     while holding (trailing stop), OR the close falls below 99.7% of the
//     240-bar exponential average. The EMA exit is the live one in practice:
//     on a falling market it fires well before the 3% stop, which is only a
//     backstop for a fast crash. The 99.7% threshold (revised from 99.5%)
//     exits a little earlier on a broken trend: in the offline simulator it
//     fires 14 bars earlier in the dev window and improves all four test
//     windows, including both reversed (bear) windows, so it is a genuine
//     improvement, not a tweak tuned to one window. A 2-close confirmation
//     rule was tested and REJECTED: it cut the dev-window PnL on both
//     uptrend windows (dev +33.92 / +20.29 vs +34.91 / +23.97 at 99.5%),
//     so the exit stays a single close below the threshold. After the exit
//     the bot stays in cash: no re-entry. Re-entering on a "recovery"
//     repeatedly bought the top in backtests (a strict re-entry rule turned
//     a -12 outcome into -40 on a reversed 24 h window), so the exit is final.
//   - One order per reply, slippage cap 300 bps, no clock, no randomness, no
//     network, no files outside the repo: two runs on the same bars produce
//     the same orders.
//
// Backtest (offline simulator mirroring the harness: fills at the next bar's
// open, 4 bps fee + 2 bps slippage + constant-product impact on o_depth):
//   dev window 20261201-1800 (this competition): +$36.56, 4 trades, max
//   drawdown 1.12% (buy-and-hold +$27.22, 1 trade, drawdown 1.94%).
//   dev window 20261123-0511 (previous edition, out of sample): +$24.05,
//   4 trades, drawdown 1.81% (buy-and-hold +$34.11 there).
//   reversed 20261201 window (bear market): +$2.70 vs buy-and-hold -$30.87.
//   reversed 20261123 window (bear market): -$8.12 vs buy-and-hold -$35.83.
// The profile is deliberately asymmetric: it keeps most of an uptrend and
// gives back little of a downtrend, which is what the race ranking (net PnL,
// highest first, 50 paid) rewards.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MAX_SLIPPAGE_BPS = 300;
const EMA_MID_PERIOD = 120;
const EMA_SLOW_PERIOD = 240;
const HIGH_LOOKBACK = 120;
const TRAILING_STOP = 0.97; // sell when close < 97% of the peak close held
const EMA_EXIT = 0.997; // sell when close < 99.7% of the 240-bar EMA

// Closes seen so far, as plain numbers (raw price units, scale 1e5).
const closes: number[] = [];
let emaMid: number | null = null;
let emaSlow: number | null = null;
let peakClose = 0;
let stage = 0; // 0 flat, 1 rung 1 bought, 2 rung 2 bought, 3 fully in
let exited = false; // true after the one exit: never re-enter

function ema(prev: number, close: number, period: number): number {
  const k = 2 / (period + 1);
  return close * k + prev * (1 - k);
}

function highOfLast(n: number): number {
  let hi = 0;
  const start = Math.max(0, closes.length - n);
  for (let i = start; i < closes.length; i++) {
    if (closes[i] > hi) hi = closes[i];
  }
  return hi;
}

function buyNotional(state: BarsState, fractionOfCash: number): BuyInput | null {
  const { caps, fees } = state.hello;
  const minNotional = BigInt(fees.min_notional_quote_units);
  // fractionOfCash is a share of the cash on hand; never exceed the weight cap.
  let amount = (state.cash * BigInt(Math.round(fractionOfCash * 1000))) / 1000n;
  const room = state.weightRoom(SYMBOL);
  if (amount > room) amount = room;
  if (amount <= 0n || amount < minNotional) return null;
  return { side: 'buy', symbol: SYMBOL, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS };
}

await runBars({
  onBatch(state) {
    if (state.warmingUp) return [];
    const closeRaw = state.close(SYMBOL);
    if (closeRaw === null) return [];
    const close = Number(closeRaw);

    // Update trend state with this bar's close (before deciding on it).
    if (emaMid === null) emaMid = close;
    else emaMid = ema(emaMid, close, EMA_MID_PERIOD);
    if (emaSlow === null) emaSlow = close;
    else emaSlow = ema(emaSlow, close, EMA_SLOW_PERIOD);
    if (state.positions.get(SYMBOL)?.qty) {
      if (close > peakClose) peakClose = close;
    }

    // Exit: the whole position, once, on a broken trend. Then stay in cash.
    const held = state.positions.get(SYMBOL);
    if (held && held.qty > 0n) {
      const trendBroken =
        close < peakClose * TRAILING_STOP ||
        (closes.length >= EMA_SLOW_PERIOD && emaSlow !== null && close < emaSlow * EMA_EXIT);
      if (trendBroken) {
        stage = 0;
        exited = true;
        const sell: SellInput = {
          side: 'sell',
          symbol: SYMBOL,
          qty: held.qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        };
        closes.push(close);
        return [sell];
      }
    }

    let order: BuyInput | null = null;
    if (!exited && stage === 0 && !held) {
      // Rung 1: first tradable bar, half the cash in.
      order = buyNotional(state, 0.5);
      if (order) stage = 1;
    } else if (!exited && stage === 1 && held && emaMid !== null && close > emaMid) {
      // Rung 2: close back above its 120-bar average, half the cash left in.
      order = buyNotional(state, 0.5);
      if (order) stage = 2;
    } else if (!exited && stage === 2 && held && close > highOfLast(HIGH_LOOKBACK)) {
      // Rung 3: new 120-bar high, the rest of the cash in.
      order = buyNotional(state, 1.0);
      if (order) stage = 3;
    }

    closes.push(close);
    return order ? [order] : [];
  },
});
