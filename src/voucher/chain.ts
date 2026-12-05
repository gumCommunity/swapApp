// Contract data through the tin.bar warehouse (`s.ton`: its own states and TVM — no tonapi, no keys).
// Stack items come as in toncenter v3: `num` — hex (`0x1f`, `-0x1`), `cell` — BOC base64.
import { Address, Cell } from '@ton/core';
import type { TinApi, TinGetMethodResult, TinStackItem } from '../tin/tin';
import { contentHash } from './payload';

type Ton = TinApi['ton'];

export class ChainError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ChainError';
    }
}

export const num = (s: TinStackItem | undefined): bigint => {
    if (!s || s.type !== 'num' || typeof s.value !== 'string') throw new ChainError('stack: number expected');
    const v = s.value;
    return v.startsWith('-') ? -BigInt(v.slice(1)) : BigInt(v);
};

export const cell = (s: TinStackItem | undefined): Cell => {
    if (!s || s.type !== 'cell' || typeof s.value !== 'string') throw new ChainError('stack: cell expected');
    return Cell.fromBase64(s.value);
};

/** An address in a cell; addr_none (or not a cell) — null. */
export const addrOpt = (s: TinStackItem | undefined): Address | null => {
    if (!s || s.type !== 'cell') return null;
    const a = cell(s).beginParse().loadAddressAny();
    return a instanceof Address ? a : null;
};

const ok = (r: TinGetMethodResult, method: string): TinStackItem[] => {
    if (r.exitCode !== 0) throw new ChainError(`${method}: exit code ${r.exitCode}`);
    return r.stack;
};

export interface RedeemerState {
    /** GUM the redeemer counts as its own (smallest units). */
    gumBalance: bigint;
    paused: boolean;
    jettonWalletSet: boolean;
    redeemedCount: bigint;
}

export function parseRedeemerData(r: TinGetMethodResult): RedeemerState {
    const s = ok(r, 'get_redeemer_data');
    return { jettonWalletSet: addrOpt(s[2]) !== null, gumBalance: num(s[3]), redeemedCount: num(s[4]), paused: num(s[5]) !== 0n };
}

export interface NftData {
    owner: Address | null;
    /** Initialized and without an owner: the redeemer burned it. */
    burned: boolean;
    /** Individual content ("0.json"): exactly what the redeemer checks. */
    contentSuffix: string;
}

export function parseNftData(r: TinGetMethodResult): NftData {
    const s = ok(r, 'get_nft_data');
    const owner = addrOpt(s[3]);
    let contentSuffix = '';
    try {
        contentSuffix = cell(s[4]).beginParse().loadStringTail();
    } catch {
        /* not a voucher content */
    }
    return { owner, burned: num(s[0]) !== 0n && owner === null, contentSuffix };
}

export const getRedeemerState = async (ton: Ton, redeemer: string) =>
    parseRedeemerData(await ton.runGetMethod(redeemer, 'get_redeemer_data'));

export const getDenomination = async (ton: Ton, redeemer: string, suffix: string): Promise<bigint> =>
    num(ok(await ton.runGetMethod(redeemer, 'get_denomination', [{ type: 'num', value: contentHash(suffix) }]), 'get_denomination')[0]);

export const getNftData = async (ton: Ton, nft: string) => parseNftData(await ton.runGetMethod(nft, 'get_nft_data'));

/** Voucher kind from the tin.bar metadata URL (`…/vouchers/0.json` → `0.json`); null — unknown. */
export function kindOfContent(content: string | null, kinds: readonly string[]): string | null {
    if (!content) return null;
    const last = content.split(/[?#]/)[0]!.split('/').pop() ?? '';
    return kinds.includes(last) ? last : null;
}
