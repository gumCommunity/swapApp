// Real answers of the tin.bar warehouse (05.12.2026, mainnet): the redeemer and vouchers.
import type { TinGetMethodResult } from '../../src/tin/tin';

export const REDEEMER = 'EQAyob7dihkwzG3JrCHkvIilR4aGM0vJ9jvCjIE1zIi9nwwa';
export const COLLECTION = 'EQDuHRGMmO4Ie4lr34yGSDOEYeDbpogKrbDA1uDBO8m1gGEm';

export const REDEEMER_DATA: TinGetMethodResult = {
    exitCode: 0,
    gasUsed: 1754,
    stack: [
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4ALuXxsJ+UGV0pX83tXdgwYCBu6RuksNFYOQUgbR7FPKvB/mSke' },
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4Adw6Ixkx3BD3Ete/GQyQZwjDwbdNEBVbYYGtwYJ3k2sBAqSLbC' },
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4AS+uwdEpfwegWpmjqTSRVz83Gbd6EYCwkLbvCiwlhJY1CMnQHt' },
        { type: 'num', value: '0x1b1ae47d42a397d600' },
        { type: 'num', value: '0x6' },
        { type: 'num', value: '0x0' },
        { type: 'cell', value: 'te6cckEBAQEAAwAAASCUQYZV' },
        { type: 'num', value: '0x0' },
    ],
};

/** Voucher #19 (5 000 GUM, "1.json") of UQC-bnbQ…. */
export const NFT_19 = 'EQAolFQAmCNjAxodYtMVn6kJpUnfx0IZEMps2IXBH_48wXRq';
export const NFT_19_OWNER = 'UQC-bnbQqpW3dg35X9QWE_LmG__RrF1DYiiErmGsJFVr9BIW';
export const NFT_DATA_19: TinGetMethodResult = {
    exitCode: 0,
    gasUsed: 1385,
    stack: [
        { type: 'num', value: '-0x1' },
        { type: 'num', value: '0x13' },
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4Adw6Ixkx3BD3Ete/GQyQZwjDwbdNEBVbYYGtwYJ3k2sBAqSLbC' },
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4AXzc7aFVK27sG/K/qCwn5cw3/6NYuobEUQlcw1hIqtfpAKmuUh' },
        { type: 'cell', value: 'te6cckEBAQEACAAADDEuanNvbv2J+Co=' },
    ],
};

/** Voucher #0 — redeemed: the account stays active, the owner is addr_none. */
export const NFT_DATA_BURNED: TinGetMethodResult = {
    exitCode: 0,
    gasUsed: 1385,
    stack: [
        { type: 'num', value: '-0x1' },
        { type: 'num', value: '0x0' },
        { type: 'cell', value: 'te6cckEBAQEAJAAAQ4Adw6Ixkx3BD3Ete/GQyQZwjDwbdNEBVbYYGtwYJ3k2sBAqSLbC' },
        { type: 'cell', value: 'te6cckEBAQEAAwAAASCUQYZV' },
        { type: 'cell', value: 'te6cckEBAQEACAAADDAuanNvbuTiyMU=' },
    ],
};

/** get_denomination answers for "0.json", "1.json", "2.json". */
export const DENOMINATIONS: Record<string, string> = {
    '0x804923faecb208a21dc6af51aa5b4fdd7ef573a2e9eccf83e71069d9861f7e73': '0x9184e72a000',
    '0x849f17c307f56895a94635405ba79cbadc307e8ad460d99e0d8144e0aca07253': '0x48c27395000',
    '0xeabd6d403cb19e527dd0e89a7fd0ca3bf6b1a7129b5f77b1d9448bb8da587fef': '0xe8d4a51000',
};
