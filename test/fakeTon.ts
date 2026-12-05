// A fake tin.bar warehouse for one or more NFT and the redeemer: state changes push `watch` frames.
import { Address, beginCell } from '@ton/core';
import type { TinAccount, TinApi, TinGetMethodResult } from '../src/tin/tin';
import { DENOMINATIONS, REDEEMER_DATA } from './fixtures/chain';

export interface NftState {
    owner: string | null;
    lt: string;
    content?: string;
}

const addrCell = (a: string | null) =>
    (a ? beginCell().storeAddress(Address.parse(a)) : beginCell().storeUint(0, 2)).endCell().toBoc().toString('base64');

export function nftDataOf(st: NftState): TinGetMethodResult {
    return {
        exitCode: 0,
        gasUsed: 1,
        stack: [
            { type: 'num', value: '-0x1' },
            { type: 'num', value: '0x1' },
            { type: 'cell', value: addrCell('EQDuHRGMmO4Ie4lr34yGSDOEYeDbpogKrbDA1uDBO8m1gGEm') },
            { type: 'cell', value: addrCell(st.owner) },
            { type: 'cell', value: beginCell().storeStringTail(st.content ?? '0.json').endCell().toBoc().toString('base64') },
        ],
    };
}

export function fakeTon(opts: { userTon?: string; redeemerTon?: string; watchFails?: boolean } = {}) {
    const nfts = new Map<string, NftState>();
    const watchers = new Map<string, Set<(a: TinAccount) => void>>();
    const calls = { getMethod: 0, watch: 0 };
    const key = (a: string) => Address.parse(a).toRawString();
    const account = (a: string): TinAccount => {
        const n = nfts.get(key(a));
        const balance = n ? '0' : key(a).startsWith('0:32a1') ? (opts.redeemerTon ?? '1927615665') : (opts.userTon ?? '5000000000');
        return { raw: key(a), balance, status: 'active', lastTxLt: n?.lt ?? '1', lastTxHash: null, codeHash: null };
    };
    const ton: TinApi['ton'] = {
        account: async (a) => account(a),
        runGetMethod: async (a, method, args) => {
            calls.getMethod++;
            if (method === 'get_redeemer_data') return REDEEMER_DATA;
            if (method === 'get_denomination') {
                const h = '0x' + BigInt(args![0]!.value as bigint).toString(16);
                return { exitCode: 0, gasUsed: 1, stack: [{ type: 'num', value: DENOMINATIONS[h] ?? '0x0' }] };
            }
            const n = nfts.get(key(a));
            if (!n) throw Object.assign(new Error('not found'), { name: 'TinError', code: 'not_found' });
            return nftDataOf(n);
        },
        watch: async (a, fn) => {
            calls.watch++;
            if (opts.watchFails) throw Object.assign(new Error('limit'), { name: 'TinError', code: 'rate_limited' });
            const set = watchers.get(key(a)) ?? new Set();
            watchers.set(key(a), set.add(fn));
            fn(account(a));
            return () => void set.delete(fn);
        },
        jettons: async () => ({ items: [] }),
    };
    return {
        ton,
        calls,
        set(a: string, st: Partial<NftState>, push = true) {
            const prev = nfts.get(key(a)) ?? { owner: null, lt: '1' };
            nfts.set(key(a), { ...prev, ...st });
            if (push) watchers.get(key(a))?.forEach((fn) => fn(account(a)));
        },
        watching: (a: string) => watchers.get(key(a))?.size ?? 0,
    };
}
