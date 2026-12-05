// Transfer bytes, contract data from real warehouse answers, the "why not" rules, pending records.
import { Address, Cell } from '@ton/core';
import { describe, expect, it } from 'vitest';
import { getDenomination, kindOfContent, parseNftData, parseRedeemerData } from '../src/voucher/chain';
import { batches, fmtUnits, selectionBlock, tonNeeded, voucherBlock, type Pool, type Voucher } from '../src/voucher/logic';
import { buildRedeemMessage, contentHash, NFT_TRANSFER_OP, REDEEM_FORWARD_AMOUNT } from '../src/voucher/payload';
import { hidesVoucher, loadPending, PENDING_TTL_MS, savePending, type PendingRec } from '../src/voucher/pending';
import type { TinApi } from '../src/tin/tin';
import { DENOMINATIONS, NFT_19, NFT_19_OWNER, NFT_DATA_19, NFT_DATA_BURNED, REDEEMER, REDEEMER_DATA } from './fixtures/chain';

const KINDS = ['0.json', '1.json', '2.json'];

describe('transfer', () => {
    it('NFT transfer to the redeemer: no excess, forward 0.015 TON, 0.03 TON attached', () => {
        const m = buildRedeemMessage(NFT_19, REDEEMER, 7n);
        expect(m.amount).toBe('30000000');
        expect(Address.parse(m.address).equals(Address.parse(NFT_19))).toBe(true);
        expect(m.address.startsWith('EQ')).toBe(true); // bounceable: a failed transfer comes back
        const p = Cell.fromBase64(m.payload).beginParse();
        expect(p.loadUint(32)).toBe(NFT_TRANSFER_OP);
        expect(p.loadUintBig(64)).toBe(7n);
        expect(p.loadAddress().equals(Address.parse(REDEEMER))).toBe(true);
        expect(p.loadAddressAny()).toBeNull();
        expect(p.loadBit()).toBe(false);
        expect(p.loadCoins()).toBe(REDEEM_FORWARD_AMOUNT);
        expect(p.loadBit()).toBe(false);
        expect(p.remainingBits).toBe(0);
    });

    it('content hashes are the ones the mainnet redeemer knows', () => {
        for (const [i, k] of KINDS.entries()) expect('0x' + contentHash(k).toString(16)).toBe(Object.keys(DENOMINATIONS)[i]);
    });
});

describe('contract data (real answers)', () => {
    it('redeemer: GUM in the pool, not paused, jetton wallet set', () => {
        const r = parseRedeemerData(REDEEMER_DATA);
        expect(r).toMatchObject({ paused: false, jettonWalletSet: true, redeemedCount: 6n });
        expect(fmtUnits(r.gumBalance, 9, 'en', 0)).toBe('499,999,901,455');
    });

    it('voucher: owner and kind; redeemed: burned', () => {
        const d = parseNftData(NFT_DATA_19);
        expect(d.burned).toBe(false);
        expect(d.contentSuffix).toBe('1.json');
        expect(d.owner!.equals(Address.parse(NFT_19_OWNER))).toBe(true);
        expect(parseNftData(NFT_DATA_BURNED)).toMatchObject({ burned: true, owner: null, contentSuffix: '0.json' });
    });

    it('a failed get-method is an error, not zero', () => {
        expect(() => parseRedeemerData({ exitCode: 11, gasUsed: null, stack: [] })).toThrow(/exit code 11/);
    });

    it('denomination: content hash as the argument', async () => {
        const seen: unknown[] = [];
        const ton = {
            runGetMethod: async (_a: string, _m: string, args: { value: bigint }[]) => {
                seen.push(args);
                return { exitCode: 0, gasUsed: 1, stack: [{ type: 'num', value: DENOMINATIONS['0x' + args[0]!.value.toString(16)] }] };
            },
        } as unknown as TinApi['ton'];
        expect(await getDenomination(ton, REDEEMER, '0.json')).toBe(10_000n * 10n ** 9n);
        expect(await getDenomination(ton, REDEEMER, '2.json')).toBe(1_000n * 10n ** 9n);
        expect(seen).toHaveLength(2);
    });

    it('kind from the tin.bar metadata URL', () => {
        expect(kindOfContent('https://cdn.gumcoin.org/vouchers/0.json', KINDS)).toBe('0.json');
        expect(kindOfContent('https://cdn.gumcoin.org/vouchers/2.json?v=3', KINDS)).toBe('2.json');
        expect(kindOfContent('https://x.y/vouchers/7.json', KINDS)).toBeNull();
        expect(kindOfContent(null, KINDS)).toBeNull();
    });
});

const GUM = 10n ** 9n;
const pool = (over: Partial<Pool['state']> = {}, ton = 2n * GUM): Pool => ({
    state: { gumBalance: 20_000n * GUM, paused: false, jettonWalletSet: true, redeemedCount: 0n, ...over },
    ton,
    amounts: new Map([
        ['0.json', 10_000n * GUM],
        ['1.json', 5_000n * GUM],
        ['2.json', 1_000n * GUM],
        ['9.json', 0n],
    ]),
});
const v = (kind: string | null, onSale = false): Voucher => ({
    address: NFT_19,
    raw: Math.random().toString(),
    index: 1n,
    name: 'v',
    image: null,
    kind,
    onSale,
});

describe('why not', () => {
    it('each voucher', () => {
        expect(voucherBlock(v('0.json'), pool())).toBeNull();
        expect(voucherBlock(v('0.json', true), pool())).toBe('on_sale');
        expect(voucherBlock(v(null), pool())).toBe('unknown_kind');
        expect(voucherBlock(v('9.json'), pool())).toBe('unknown_kind');
        expect(voucherBlock(v('0.json'), null)).toBe('not_ready');
        expect(voucherBlock(v('0.json'), pool({ paused: true }))).toBe('paused');
        expect(voucherBlock(v('0.json'), pool({ jettonWalletSet: false }))).toBe('not_ready');
        expect(voucherBlock(v('0.json'), pool({}, 100_000_000n))).toBe('unavailable');
        expect(voucherBlock(v('0.json'), pool({ gumBalance: 9_999n * GUM }))).toBe('pool_empty');
    });

    it('selection: the pool must cover the sum; TON for every voucher', () => {
        const two = [v('0.json'), v('0.json')];
        expect(selectionBlock(two, pool(), GUM)).toBeNull();
        expect(selectionBlock([...two, v('2.json')], pool(), GUM)).toBe('pool_empty');
        expect(tonNeeded(3)).toBe(110_000_000n);
        expect(selectionBlock([v('2.json'), v('2.json'), v('2.json')], pool(), 109_999_999n)).toBe('low_ton');
        expect(selectionBlock([v('2.json')], pool(), null)).toBeNull(); // unknown balance: the wallet decides
        // 5 vouchers on a v4 wallet are 2 transfers: two sending fees
        const five = Array.from({ length: 5 }, () => v('2.json'));
        expect(tonNeeded(5, 2)).toBe(190_000_000n);
        expect(selectionBlock(five, pool(), 189_999_999n, 4)).toBe('low_ton');
        expect(selectionBlock(five, pool(), 189_999_999n, 32)).toBeNull();
    });

    it('transfers by the wallet limit', () => {
        expect(batches([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4)).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10]]);
        expect(batches([1, 2, 3], 32)).toEqual([[1, 2, 3]]);
        expect(batches([1, 2, 3, 4, 5], Number.NaN)).toHaveLength(2); // unknown — as v4
    });

    it('numbers by language', () => {
        expect(fmtUnits(10_000n * GUM, 9, 'en')).toBe('10,000');
        expect(fmtUnits(10_000n * GUM, 9, 'ru').replace(/\s/g, ' ')).toBe('10 000');
        expect(fmtUnits(30_000_000n, 9, 'ru')).toBe('0,03');
        expect(fmtUnits(1_234_567_891n, 9, 'en', 2)).toBe('1.23');
    });
});

describe('pending records', () => {
    const mem = (): Storage => {
        const m = new Map<string, string>();
        return {
            getItem: (k) => m.get(k) ?? null,
            setItem: (k, val) => void m.set(k, val),
            removeItem: (k) => void m.delete(k),
            clear: () => m.clear(),
            key: () => null,
            get length() {
                return m.size;
            },
        };
    };
    const rec = (at: number): PendingRec => ({
        nft: NFT_19,
        raw: '0:aa',
        name: 'v',
        image: null,
        amount: '1',
        ltBefore: '5',
        at,
        validUntil: 0,
        state: 'sent',
    });

    it('per wallet, expire after the TTL, survive broken JSON', () => {
        const s = mem();
        savePending(s, 'A', [rec(1_000), rec(1_000 + PENDING_TTL_MS)]);
        expect(loadPending(s, 'A', 1_000 + PENDING_TTL_MS + 1)).toHaveLength(1);
        expect(loadPending(s, 'B', 0)).toEqual([]);
        s.setItem('swapapp:pending:v1:A', '{oops');
        expect(loadPending(s, 'A')).toEqual([]);
        savePending(s, 'A', []);
        expect(s.length).toBe(0);
        expect(loadPending(null, 'A')).toEqual([]);
    });

    it('which states hide the voucher from the list', () => {
        expect(hidesVoucher('sent')).toBe(true);
        expect(hidesVoucher('burned')).toBe(true);
        expect(hidesVoucher('returned')).toBe(false);
        expect(hidesVoucher('not_sent')).toBe(false);
    });
});
