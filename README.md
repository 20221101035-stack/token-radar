[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/20221101035-stack/token-radar/rank.svg)](https://make.fun/c/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/20221101035-stack/token-radar/reward.svg)](https://make.fun/c/token-radar-01)

# Token Radar

A launch radar for tokens that do not exist yet. It takes one frozen
DefiLlama snapshot (`input/snapshot.json`, fetched 2026-11-14), scores every
protocol the snapshot records as having no token, and ranks them by the value
a launch would imply — with a farm plan attached to each row.

## What it does

- **Board:** 198 pre-token protocols in implied-value order. The watchlist of
  40 (TVL $50M+ with no token on record) is only the floor: the board adds
  158 further rankable pre-token protocols, above and below it. Wrapped,
  staked and bridged versions of tokens that already trade — WBTC, Binance
  staked ETH, bridges, liquid staking — are left out of the ranking
  altogether, and so are exchanges and versioned pools.
- **Model `radar-2`:** `implied = round(TVL x 0.30 x growth x maturity x breadth)`,
  with growth from the 7-day TVL change (clamped -50%..+100%, weight 0.60),
  maturity from the time the protocol has run with no token (0.60..1.00 across
  3 years), and breadth worth up to 10% for deployment on more chains. A
  single function scores all rows; no name gets special treatment.
- **Dashboard:** a static page (`dashboard/`) that makes no network requests:
  a top-3 podium, a TVL-by-category chart, search plus category, chain and
  min-TVL filters, sortable columns, pagination, a separate live-token view
  showing real market caps, a detail drawer per protocol (model breakdown and
  farm plan), and a model sandbox that re-ranks the table live under
  different constants.
- **Farm plans:** six concrete steps per row, each with a cost and a time,
  built from the protocol's own category, chains, TVL and age.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

`main.ts` (Node 22, standard library only) writes `board.json`, `data.js`,
`dashboard/`, `screenshots/` and `dossier.json` into the output directory.
Open `out/dashboard/index.html` in a browser to use the board.

## Files

- `main.ts` — entry point: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the radar-2 model, the board builder and the farm plans.
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework).
- `screenshots/` — the board, a protocol detail view, and a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.

## Honest limits

"Records no token" reports what the snapshot says. It never proves a protocol
has no token, and it never promises one is coming. Implied value is this
entry's own estimate from TVL, growth, age and chain breadth — not a price,
not a valuation, and not a prediction of an airdrop. The snapshot is frozen
at 2026-11-14 and does not update.
