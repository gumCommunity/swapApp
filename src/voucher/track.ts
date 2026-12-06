// Following a sent voucher: user → redeemer → burned (GUM sent) or back to the user.
// tin.bar pushes every change of the NFT account (`s.ton.watch`); a slow check every 15 s covers a missed
// frame. Each check reads `get_nft_data` from the tin.bar warehouse (its own TVM, no indexer request).
import type { TinAccount, TinApi } from '../tin/tin';
import { getNftData, type NftData } from './chain';
import type { PendingRec, PendingState } from './pending';

type Ton = TinApi['ton'];

export interface TrackOptions {
    userRaw: string;
    redeemerRaw: string;
    /** At the redeemer longer than this — "stuck" (normally it takes seconds). */
    stuckMs?: number;
    /** No result at all — give up watching (the record stays for the TTL). */
    timeoutMs?: number;
    /** After `validUntil` + this, an untouched voucher was never sent: the transfer expired. */
    expiredGraceMs?: number;
    /** "Came back" is final and alarming: confirmed by a second look at least this much later. */
    confirmReturnMs?: number;
    pollMs?: number;
    /** Ask tin.bar to push changes (it allows 10 watched accounts per app); false — the slow check only. */
    watch?: boolean;
    now?: () => number;
}

export interface Observation {
    nft: NftData;
    lastTxLt: string | null;
}

/** One look at the NFT → the state (pure). `sawRedeemer` — the redeemer held it at some point. */
export function classify(
    o: Observation,
    rec: Pick<PendingRec, 'ltBefore'>,
    opt: { userRaw: string; redeemerRaw: string; sawRedeemer: boolean },
): 'burned' | 'at_redeemer' | 'returned' | 'waiting' {
    if (o.nft.burned) return 'burned';
    const owner = o.nft.owner?.toRawString().toLowerCase() ?? null;
    if (owner === opt.redeemerRaw) return 'at_redeemer';
    if (owner === opt.userRaw) {
        // back with the user after a new transaction: it went to the redeemer and came back (or the transfer
        // failed on the NFT) — either way the voucher is safe in the wallet
        if (opt.sawRedeemer || (rec.ltBefore !== null && o.lastTxLt !== null && o.lastTxLt !== rec.ltBefore)) return 'returned';
    }
    return 'waiting';
}

export interface Tracker {
    stop(): void;
    done: Promise<PendingState>;
}

export function trackVoucher(ton: Ton, rec: PendingRec, onState: (s: PendingState) => void, o: TrackOptions): Tracker {
    const now = o.now ?? Date.now;
    const stuckMs = o.stuckMs ?? 120_000;
    const timeoutMs = o.timeoutMs ?? 12 * 60_000;
    const graceMs = o.expiredGraceMs ?? 60_000;
    let sawRedeemer = rec.state === 'at_redeemer';
    // "came back" seen once — confirm later (a first look can read a cached answer of the old state)
    let returnSeenAt: number | null = null;
    const confirmMs = o.confirmReturnMs ?? 4_000;
    let confirmTimer: ReturnType<typeof setTimeout> | null = null;
    let atRedeemerSince: number | null = sawRedeemer ? now() : null;
    let stopped = false;
    let checking = false;
    let again = false;
    let unwatch: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let finish!: (s: PendingState) => void;
    const done = new Promise<PendingState>((resolve) => (finish = resolve));

    const stop = () => {
        if (stopped) return;
        stopped = true;
        if (timer) clearInterval(timer);
        if (confirmTimer) clearTimeout(confirmTimer);
        unwatch?.();
    };
    const end = (s: PendingState) => {
        if (stopped) return;
        stop();
        onState(s);
        finish(s);
    };

    async function check(acc?: TinAccount) {
        if (stopped) return;
        if (checking) {
            again = true;
            return;
        }
        checking = true;
        try {
            const account = acc ?? (await ton.account(rec.nft));
            const nft = await getNftData(ton, rec.nft);
            if (stopped) return;
            const st = classify({ nft, lastTxLt: account.lastTxLt }, rec, { userRaw: o.userRaw, redeemerRaw: o.redeemerRaw, sawRedeemer });
            if (st === 'burned') return end(st);
            if (st === 'returned') {
                if (returnSeenAt !== null && now() - returnSeenAt >= confirmMs) return end(st);
                if (returnSeenAt === null) {
                    returnSeenAt = now();
                    confirmTimer = setTimeout(() => void check(), confirmMs + 100);
                }
                return;
            }
            returnSeenAt = null; // not "back" any more — the first look was old
            if (st === 'at_redeemer') {
                if (!sawRedeemer) {
                    sawRedeemer = true;
                    atRedeemerSince = now();
                    onState('at_redeemer');
                } else if (atRedeemerSince !== null && now() - atRedeemerSince > stuckMs) return end('stuck');
            } else if (!sawRedeemer && account.lastTxLt === rec.ltBefore && rec.ltBefore !== null && now() > rec.validUntil * 1000 + graceMs) {
                return end('not_sent'); // the transfer can no longer be included: the voucher never left
            }
            if (now() - rec.at > timeoutMs) end('timeout');
        } catch {
            if (now() - rec.at > timeoutMs) end('timeout'); // tin.bar hiccup: the next check tries again
        } finally {
            checking = false;
            if (again && !stopped) {
                again = false;
                void check();
            }
        }
    }

    if (o.watch === false) void check();
    else
        ton.watch(rec.nft, (acc) => void check(acc)).then(
            (u) => (stopped ? u() : (unwatch = u)),
            () => void check(), // no live updates (limit, old tin.bar): the slow check works alone
        );
    timer = setInterval(() => void check(), o.pollMs ?? 15_000);
    return { stop, done };
}
