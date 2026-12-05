// Vouchers already sent to the redeemer: hidden from the list at once (without waiting for tin.bar to see the
// new owner) and tracked until the result — also after a page reload. Kept in localStorage per wallet.
export type PendingState = 'sent' | 'at_redeemer' | 'burned' | 'returned' | 'not_sent' | 'stuck' | 'timeout';

export interface PendingRec {
    nft: string;
    /** `0:hex` lowercase. */
    raw: string;
    name: string;
    image: string | null;
    /** GUM expected (smallest units, string). */
    amount: string;
    /** lt of the NFT's last transaction before sending (null — unknown). */
    ltBefore: string | null;
    /** When sent (ms) and until when the transfer is valid (unix seconds). */
    at: number;
    validUntil: number;
    state: PendingState;
}

/** Records live this long: enough for the result and for tin.bar to see the burn. */
export const PENDING_TTL_MS = 15 * 60_000;
const VERSION = 1;
const key = (wallet: string) => `swapapp:pending:v${VERSION}:${wallet}`;

/** Final: the voucher is redeemed, or it is back in the wallet (shown in the list again). */
export const isFinal = (s: PendingState) => s === 'burned' || s === 'returned' || s === 'not_sent' || s === 'stuck' || s === 'timeout';
/** Still hidden from the voucher list. */
export const hidesVoucher = (s: PendingState) => s === 'sent' || s === 'at_redeemer' || s === 'burned' || s === 'stuck';

export function loadPending(storage: Storage | null, wallet: string, now = Date.now()): PendingRec[] {
    if (!storage) return [];
    try {
        const list = JSON.parse(storage.getItem(key(wallet)) ?? '[]') as PendingRec[];
        return Array.isArray(list) ? list.filter((r) => r && typeof r.raw === 'string' && now - r.at < PENDING_TTL_MS) : [];
    } catch {
        return [];
    }
}

export function savePending(storage: Storage | null, wallet: string, list: readonly PendingRec[]): void {
    if (!storage) return;
    try {
        if (list.length) storage.setItem(key(wallet), JSON.stringify(list));
        else storage.removeItem(key(wallet));
    } catch {
        /* private mode or full: tracking still works until the page is closed */
    }
}

/** localStorage if the browser allows it (it may throw in a sandboxed frame). */
export function safeStorage(): Storage | null {
    try {
        const s = window.localStorage;
        s.getItem('');
        return s;
    } catch {
        return null;
    }
}
