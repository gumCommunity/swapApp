// Build-time settings from .env.local (see .env.example and README). tin.bar works on mainnet.
const env = import.meta.env;

/** `https://tin.bar/app/<slug>` — where "Open in tin.bar" leads; empty — the tin.bar app catalog. */
export const TINBAR_APP_URL: string = env.VITE_TINBAR_APP_URL ?? '';

/** tin.bar for NFT data (`/api/v1`); another one only for a test stand. */
export const TINBAR_ORIGIN: string = env.VITE_TINBAR_ORIGIN || 'https://tin.bar';

/** Current mainnet redeemer and the voucher collection (gumCommunity/voucher-redeemer, deployments.json). */
export const REDEEMER_ADDRESS: string = env.VITE_REDEEMER_ADDRESS || 'EQAyob7dihkwzG3JrCHkvIilR4aGM0vJ9jvCjIE1zIi9nwwa';
export const COLLECTION_ADDRESS: string = env.VITE_COLLECTION_ADDRESS || 'EQDuHRGMmO4Ie4lr34yGSDOEYeDbpogKrbDA1uDBO8m1gGEm';

/** Voucher kinds (item content); GUM amounts are read from the redeemer contract. */
export const VOUCHER_KINDS = ['0.json', '1.json', '2.json'] as const;
export const GUM_DECIMALS = 9;

export const EXPLORER = 'https://tonviewer.com';
