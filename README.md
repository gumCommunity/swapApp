# Vouchers → GUM

A [tin.bar](https://tin.bar) mini app that exchanges [Gumcoin NFT vouchers](https://github.com/gumCommunity/nft-voucher)
for GUM through the [voucher redeemer](https://github.com/gumCommunity/voucher-redeemer) contract.

- The user picks vouchers (up to 100) and signs them in the tin.bar window and the wallet: one transfer
  takes as many vouchers as the wallet signs at once — **4 for v4 wallets, up to 32 for W5**
  (`s.maxMessages`, tin.bar learns it from the wallet); more go as several transfers in a row.
- Each voucher goes to the redeemer, which checks it, burns it and sends GUM — usually within seconds.
- The voucher leaves the list at once and is followed until the result: "Done: +10 000 GUM", or "came back
  to your wallet" (the redeemer returns what it cannot pay for: paused, empty pool, unknown kind).
- No server, no keys, no tonapi: everything comes from tin.bar.

The app works **inside tin.bar only** (the wallet and the transfer confirmation are tin.bar's). Opened
anywhere else, the page shows "Open in tin.bar".

Built on [tinCommunity/miniapp-template](https://github.com/tinCommunity/miniapp-template).

## Where the data comes from

| What | From | |
| --- | --- | --- |
| Vouchers of the wallet, images, "on sale" | tin.bar open API — `s.nft.mine({ collection })` | tin.bar indexes the collection |
| Voucher kind (`0.json` …) | `content` of the NFT in that answer; if missing — `get_nft_data` | exactly what the redeemer checks |
| GUM in the pool, paused, ready | `get_redeemer_data` — `s.ton.runGetMethod` | tin.bar warehouse: its own TVM, shared cache |
| GUM per voucher kind | `get_denomination(hash(content))` | read from the contract, not hard-coded |
| TON of the redeemer and the user | `s.ton.account` | the redeemer needs ≥ 0.18 TON; the user 0.03 per voucher + 0.02 |
| The result | `s.ton.watch(nft)` + `get_nft_data` (check every 15 s as a fallback) | burned = initialized without an owner |

A redeemed voucher stays on-chain as an active account without an owner, so "burned" is read from
`get_nft_data`, not from the account status.

## The transfer

Exactly the one of the redeemer's own page (`src/voucher/payload.ts`, tested there against the contract):
a TEP-62 NFT transfer to the redeemer, `response_destination = none`, `forward_amount = 0.015 TON`,
**0.03 TON attached** — the network fee, not returned. One message per voucher; a transfer holds up to
`s.maxMessages` of them, each transfer also pays its own sending fee (0.02 TON is kept for it).

## Following a voucher

tin.bar pushes changes of up to 10 accounts per app, so the first 8 followed vouchers get live updates and the
rest are checked slowly (all together not more than 24 checks a minute — tin.bar allows 120 requests a minute).

Sent vouchers are kept in `localStorage` per wallet for 15 minutes (`src/voucher/pending.ts`): they stay
hidden from the list and keep being followed after a reload, until tin.bar sees the new owner.

| State | When |
| --- | --- |
| `sent` | signed; the NFT has not changed yet |
| `at_redeemer` | the redeemer owns it, GUM on the way |
| `burned` | done; tin.bar is asked to re-read the NFT (`s.nft.refresh`) |
| `returned` | back with the user after a new transaction — shown in the list again |
| `not_sent` | nothing happened a minute past `validUntil`: the transfer can no longer be included |
| `stuck` | held by the redeemer for 2 minutes without processing — contact support (the owner can `rescue_nft`) |
| `timeout` | no result in 12 minutes |

## Develop

```bash
npm install
cp .env.example .env.local   # VITE_DEV_WALLET=UQ… to see real vouchers
npm run dev                  # a fake tin.bar: real data, transfers are NOT sent (shown in a confirm window)
npm test
```

Settings (`.env.local`, all public): `VITE_TINBAR_APP_URL` — where "Open in tin.bar" leads;
`VITE_REDEEMER_ADDRESS` / `VITE_COLLECTION_ADDRESS` — default to the current mainnet ones
(`voucher-redeemer/deployments.json`). If the redeemer is ever replaced, change the default in
`src/config.ts` together with that file.

| File | What |
| --- | --- |
| `src/app.ts` | the page: list, selection, transfer, progress |
| `src/voucher/payload.ts` | the redeem transfer (same bytes as the redeemer's page) |
| `src/voucher/chain.ts` | reading the redeemer and vouchers through tin.bar |
| `src/voucher/logic.ts` | why a voucher or a selection cannot be exchanged now |
| `src/voucher/track.ts` | following a sent voucher |
| `src/voucher/pending.ts` | sent vouchers across reloads |
| `src/i18n.ts` | texts, EN and RU |
| `src/tin/*` | tin.js adapter from the template (`test/fixtures/tin-v1.js` — copy of tin.js for tests) |

## Deploy to GitHub Pages

One time: repository **Settings → Pages → Source: Deploy from a branch → `gh-pages`, `/ (root)`**.

```bash
npm run deploy   # builds and pushes dist/ to the gh-pages branch
```

Then add (or point) the app on tin.bar: **My apps** → the page address `https://gumcommunity.github.io/swapApp/`.

## License

MIT
