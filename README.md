[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/20221101035-stack/token-radar/rank.svg)](https://make.fun/c/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/20221101035-stack/token-radar/reward.svg)](https://make.fun/c/token-radar-01)

# Token Radar

The best token launch radar: it reads a sealed DefiLlama snapshot
(`input/snapshot.json`, fetched 2026-11-14) and ranks the protocols that
record no token by what their launch would be worth, each with the steps to
farm it.

## What it does

- **Board:** 198 pre-token protocols ranked by implied value. The 40-protocol
  watchlist (TVL $50M+, no token on record) is the floor, never the ceiling:
  the board adds 158 more rankable pre-token protocols below and above it.
  Wrapped, staked and bridged products of tokens that already trade (WBTC,
  Binance staked ETH, bridges, liquid staking) are excluded from the ranking
  entirely, as are exchanges and versioned pools.
- **Model `radar-2`:** `implied = round(TVL x 0.30 x growth x maturity x breadth)`,
  where growth comes from the 7-day TVL change (clamped -50%..+100%, weight
  0.60), maturity from how long the protocol has run with no token (0.60..1.00
  over 3 years), and breadth adds up to 10% for deployment on more chains.
  One function scores every row; no name is special-cased.
- **Dashboard:** a static, no-network page (`dashboard/`) with a top-3 podium,
  a category TVL chart, search / category / chain / min-TVL filters, sortable
  columns, pagination, a live-token view set aside with real market caps, a
  per-protocol detail drawer (model breakdown + farm plan), and a model
  sandbox that re-ranks the table live with different constants.
- **Farm plans:** every row carries six concrete steps with cost and time,
  derived from the protocol's own category, chains, TVL and age.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

`main.ts` (Node 22, standard library only) writes `board.json`, `data.js`,
`dashboard/`, `screenshots/` and `dossier.json` to the output directory.
Open `out/dashboard/index.html` in a browser to use the board.

## Files

- `main.ts` — entry point: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the radar-2 model, the board builder and the farm plans.
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework).
- `screenshots/` — the board, a protocol detail view, and a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.

## Honest limits

"Records no token" is what the snapshot says, never proof a protocol has
none, and never a promise one is coming. Implied value is this entry's own
estimate from TVL, growth, age and chain breadth; it is not a price, a
valuation or a prediction of an airdrop. The snapshot is frozen at
2026-11-14 and does not update.
