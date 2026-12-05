// What can be redeemed and why not — pure functions (tested without a browser).
import type { RedeemerState } from './chain';
import { REDEEM_TX_AMOUNT, REDEEMER_MIN_TON, USER_FEE_RESERVE } from './payload';

/**
 * Vouchers selected at once. One transfer takes as many as the wallet signs (`Session.maxMessages`:
 * 4 for v4, up to 32 for W5); a bigger selection goes as several transfers in a row.
 */
export const MAX_SELECTED = 100;

/** Split the selection into transfers of `perTransfer` vouchers. */
export function batches<T>(list: readonly T[], perTransfer: number): T[][] {
    const n = Number.isFinite(perTransfer) && perTransfer >= 1 ? Math.floor(perTransfer) : 4;
    return Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
}

export interface Voucher {
    address: string;
    /** `0:hex` lowercase. */
    raw: string;
    index: bigint;
    name: string;
    image: string | null;
    /** "0.json" etc.; null — not a known voucher kind. */
    kind: string | null;
    onSale: boolean;
}

export interface Pool {
    state: RedeemerState;
    /** TON of the redeemer: it pays the burn and the GUM transfer before the voucher's TON comes back. */
    ton: bigint;
    /** Voucher kind → GUM (smallest units); 0 — not accepted. */
    amounts: ReadonlyMap<string, bigint>;
}

export type Block = 'on_sale' | 'unknown_kind' | 'not_ready' | 'paused' | 'unavailable' | 'pool_empty' | 'low_ton';

export const amountOf = (v: Voucher, pool: Pool | null): bigint => (v.kind && pool?.amounts.get(v.kind)) || 0n;

/** Why this voucher cannot be redeemed now (null — it can). */
export function voucherBlock(v: Voucher, pool: Pool | null): Block | null {
    if (v.onSale) return 'on_sale';
    if (!pool) return 'not_ready';
    const amount = amountOf(v, pool);
    if (!amount) return 'unknown_kind';
    return poolBlock(pool) ?? (pool.state.gumBalance < amount ? 'pool_empty' : null);
}

/** The redeemer as a whole (null — works). */
export function poolBlock(pool: Pool): Block | null {
    if (!pool.state.jettonWalletSet) return 'not_ready';
    if (pool.state.paused) return 'paused';
    if (pool.ton < REDEEMER_MIN_TON) return 'unavailable';
    return null;
}

/** TON the user needs for `n` vouchers sent as `transfers` transfers (each pays its own sending fee). */
export const tonNeeded = (n: number, transfers = 1): bigint => REDEEM_TX_AMOUNT * BigInt(n) + USER_FEE_RESERVE * BigInt(transfers);

/** Why the selection cannot be sent (null — it can): each voucher, the pool for the sum, TON for fees. */
export function selectionBlock(
    list: readonly Voucher[],
    pool: Pool | null,
    userTon: bigint | null,
    perTransfer = 4,
): Block | null {
    for (const v of list) {
        const b = voucherBlock(v, pool);
        if (b) return b;
    }
    if (!pool || !list.length) return null;
    const sum = list.reduce((a, v) => a + amountOf(v, pool), 0n);
    if (pool.state.gumBalance < sum) return 'pool_empty';
    if (userTon !== null && userTon < tonNeeded(list.length, batches(list, perTransfer).length)) return 'low_ton';
    return null;
}

/** `10000000000000` with 9 decimals → `10 000` (grouping by the language). */
export function fmtUnits(units: bigint, decimals: number, lang = 'en', maxFrac = 4): string {
    const base = 10n ** BigInt(decimals);
    const neg = units < 0n;
    const u = neg ? -units : units;
    const int = new Intl.NumberFormat(lang).format(u / base);
    const frac = (u % base).toString().padStart(decimals, '0').slice(0, maxFrac).replace(/0+$/, '');
    const sep = new Intl.NumberFormat(lang).format(1.5).charAt(1);
    return `${neg ? '-' : ''}${int}${frac ? sep + frac : ''}`;
}
