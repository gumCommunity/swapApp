// Following a sent voucher on the fake warehouse: burned, returned, never sent, stuck, no live updates.
import { Address } from '@ton/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingRec, PendingState } from '../src/voucher/pending';
import { trackVoucher } from '../src/voucher/track';
import { NFT_19, NFT_19_OWNER, REDEEMER } from './fixtures/chain';
import { fakeTon } from './fakeTon';

const raw = (a: string) => Address.parse(a).toRawString().toLowerCase();
const opt = { userRaw: raw(NFT_19_OWNER), redeemerRaw: raw(REDEEMER) };

const rec = (over: Partial<PendingRec> = {}): PendingRec => ({
    nft: NFT_19,
    raw: raw(NFT_19),
    name: '5 000 GUM Voucher',
    image: null,
    amount: '5000000000000',
    ltBefore: '100',
    at: Date.now(),
    validUntil: Math.floor(Date.now() / 1000) + 300,
    state: 'sent',
    ...over,
});

beforeEach(() => void vi.useFakeTimers({ now: 1_800_000_000_000 }));
afterEach(() => void vi.useRealTimers());

function run(f: ReturnType<typeof fakeTon>, r = rec()) {
    const states: PendingState[] = [];
    const t = trackVoucher(f.ton, r, (s) => states.push(s), opt);
    return { t, states };
}

describe('tracking a voucher', () => {
    it('user → redeemer → burned: done from live frames, watch stopped', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t, states } = run(f);
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: REDEEMER, lt: '101' });
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: null, lt: '103' });
        await vi.advanceTimersByTimeAsync(10);
        expect(await t.done).toBe('burned');
        expect(states).toEqual(['at_redeemer', 'burned']);
        expect(f.watching(NFT_19)).toBe(0);
    });

    it('came back to the user after the redeemer — returned', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t } = run(f);
        f.set(NFT_19, { owner: REDEEMER, lt: '101' });
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '103' });
        await vi.advanceTimersByTimeAsync(5_000); // «вернулся» — подтверждается второй проверкой
        expect(await t.done).toBe('returned');
    });

    it('first look is old (new lt, owner still the user), then burned — done, not "came back" (06.12.2026)', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t, states } = run(f);
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '101' }); // кадр пришёл, ответ get-метода — ещё старый
        await vi.advanceTimersByTimeAsync(1_000);
        f.set(NFT_19, { owner: null, lt: '103' });
        await vi.advanceTimersByTimeAsync(5_000);
        expect(await t.done).toBe('burned');
        expect(states).toEqual(['burned']);
    });

    it('the transfer failed on the NFT (new lt, still the user) — returned', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t } = run(f);
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '101' });
        await vi.advanceTimersByTimeAsync(5_000);
        expect(await t.done).toBe('returned');
    });

    it('nothing happened past validUntil — not sent (the voucher never left)', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t, states } = run(f);
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        expect(states).toEqual([]);
        await vi.advanceTimersByTimeAsync(2 * 60_000);
        expect(await t.done).toBe('not_sent');
    });

    it('held by the redeemer for minutes — stuck', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: REDEEMER, lt: '101' });
        const { t, states } = run(f);
        await vi.advanceTimersByTimeAsync(3 * 60_000);
        expect(await t.done).toBe('stuck');
        expect(states).toEqual(['at_redeemer', 'stuck']);
    });

    it('no live updates — the slow check still finds the result', async () => {
        const f = fakeTon({ watchFails: true });
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t } = run(f);
        await vi.advanceTimersByTimeAsync(10);
        f.set(NFT_19, { owner: null, lt: '103' }, false);
        await vi.advanceTimersByTimeAsync(16_000);
        expect(await t.done).toBe('burned');
    });

    it('stop() — no more checks', async () => {
        const f = fakeTon();
        f.set(NFT_19, { owner: NFT_19_OWNER, lt: '100' });
        const { t, states } = run(f);
        await vi.advanceTimersByTimeAsync(10);
        t.stop();
        const n = f.calls.getMethod;
        f.set(NFT_19, { owner: null, lt: '103' });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(f.calls.getMethod).toBe(n);
        expect(states).toEqual([]);
    });
});
