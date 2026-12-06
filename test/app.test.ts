// @vitest-environment happy-dom
// The page on a fake session: list from tin.bar, selection up to 4, one transfer, the voucher leaves the list
// at once and comes back only if it was returned; the record survives a reload.
import { Address } from '@ton/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runApp } from '../src/app';
import type { Nft, NftPage } from '../src/tin/api';
import type { Session } from '../src/tin/session';
import type { TinTx } from '../src/tin/tin';
import { COLLECTION, NFT_19_OWNER as USER, REDEEMER } from './fixtures/chain';
import { fakeTon } from './fakeTon';

const addr = (i: number) => new Address(0, Buffer.alloc(32, i + 1)).toString({ bounceable: true });
const nft = (i: number, kind = '0.json', sale = false): Nft => ({
    address: addr(i),
    raw: new Address(0, Buffer.alloc(32, i + 1)).toRawString(),
    collection: { address: COLLECTION, name: 'Gumcoin Vouchers' },
    index: String(i),
    name: `Voucher #${i}`,
    description: null,
    media: { thumb: null, large: null, animation: null },
    attributes: [],
    owner: USER,
    sale: sale ? ({ kind: 'sale', prices: [] } as unknown as Nft['sale']) : null,
    content: `https://cdn.gumcoin.org/vouchers/${kind}`,
    nsfw: false,
    scam: false,
    updatedAt: '',
});

function memStorage(): Storage {
    const m = new Map<string, string>();
    return {
        getItem: (k) => m.get(k) ?? null,
        setItem: (k, v) => void m.set(k, v),
        removeItem: (k) => void m.delete(k),
        clear: () => m.clear(),
        key: () => null,
        get length() {
            return m.size;
        },
    };
}

function session(items: Nft[], f = fakeTon(), maxMessages = 4) {
    const sent: TinTx[] = [];
    const refreshed: string[] = [];
    let owned = [...items];
    const s = {
        context: {} as Session['context'],
        lang: 'ru',
        scheme: 'light',
        wallet: USER,
        maxMessages,
        initData: null,
        getInitData: async () => null,
        connect: async () => USER,
        sendTransaction: vi.fn(async (tx: TinTx) => {
            sent.push(tx);
            return { boc: 'x' };
        }),
        openLink: async () => {},
        close: async () => {},
        onChange: () => () => {},
        nft: {
            mine: async (o: { collection?: string }) => {
                expect(o.collection).toBe(COLLECTION);
                return { items: owned, cursor: null } as NftPage;
            },
            refresh: async (a: string) => {
                refreshed.push(a);
                return { queued: true };
            },
        },
        jettons: {},
        ton: f.ton,
    } as unknown as Session;
    for (const n of items) f.set(n.address, { owner: USER, lt: '100', content: n.content!.split('/').pop() }, false);
    return { s, f, sent, refreshed, own: (list: Nft[]) => (owned = list) };
}

let root: HTMLElement;
beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    document.body.innerHTML = '<main id="app"></main>';
    root = document.getElementById('app')!;
});
afterEach(() => void vi.useRealTimers());

const tiles = () => [...root.querySelectorAll<HTMLButtonElement>('.tile')];
const button = () => root.querySelector<HTMLButtonElement>('.bar .btn')!;
const settle = () => vi.advanceTimersByTimeAsync(20);

describe('the page', () => {
    it('vouchers with amounts from the redeemer; on sale — blocked', async () => {
        const { s } = session([nft(1), nft(2, '2.json'), nft(3, '1.json', true)]);
        runApp(s, { storage: memStorage(), root });
        await settle();
        expect(tiles().map((t) => t.querySelector('.tile-name')!.textContent!.replace(/\s/g, ' '))).toEqual([
            '10 000 GUM',
            '1 000 GUM',
            '5 000 GUM',
        ]);
        expect(tiles()[2]!.classList.contains('blocked')).toBe(true);
        expect(tiles()[2]!.textContent).toContain('снимите с продажи');
        tiles()[2]!.click();
        expect(root.querySelector<HTMLElement>('.bar')!.hidden).toBe(true);
    });

    it('select → one transfer to the redeemer (W5: all 5 with one signature)', async () => {
        const { s, sent } = session([0, 1, 2, 3, 4].map((i) => nft(i)), fakeTon(), 32);
        runApp(s, { storage: memStorage(), root });
        await settle();
        tiles().forEach((t) => t.click());
        expect(root.querySelectorAll('.tile.selected')).toHaveLength(5);
        expect(button().textContent!.replace(/\s/g, ' ')).toBe('Обменять 5 ваучеров · 50 000 GUM');
        expect(root.querySelector('.bar .small')!.textContent).not.toContain('подпис');
        button().click();
        await settle();
        expect(sent).toHaveLength(1);
        expect(sent[0]!.messages.map((m) => m.address)).toEqual([0, 1, 2, 3, 4].map(addr));
        expect(sent[0]!.messages.every((m) => m.amount === '30000000')).toBe(true);
        expect(sent[0]!.validUntil).toBe(1_800_000_000 + 300);
        // gone from the list at once, shown "in progress"
        expect(tiles()).toHaveLength(0);
        expect(root.querySelectorAll('.row-item.sent')).toHaveLength(5);
    });

    it('v4 wallet: 10 vouchers — 3 signatures of 4, 4 and 2; cancelled on the 2nd — the rest stays selected', async () => {
        const { s, sent } = session([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => nft(i, '2.json')));
        runApp(s, { storage: memStorage(), root });
        await settle();
        root.querySelector<HTMLButtonElement>('.select-all')!.click();
        expect(root.querySelectorAll('.tile.selected')).toHaveLength(10);
        expect(root.querySelector('.bar .small')!.textContent).toContain('3 подписи: кошелёк подписывает до 4 ваучеров');
        (s.sendTransaction as ReturnType<typeof vi.fn>)
            .mockImplementationOnce(async (tx: TinTx) => (sent.push(tx), { boc: 'x' }))
            .mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'WalletError', code: 'user_rejected' }));
        button().click();
        await settle();
        expect(sent.map((t) => t.messages.length)).toEqual([4]);
        expect(root.querySelector('.status')!.textContent).toContain('Отправлено 4 из 10');
        expect(root.querySelectorAll('.tile.selected')).toHaveLength(6);
        expect(root.querySelectorAll('.row-item.sent')).toHaveLength(4);

        button().click(); // again: the 6 left go as 4 + 2
        await settle();
        expect(sent.map((t) => t.messages.length)).toEqual([4, 4, 2]);
        expect(root.querySelectorAll('.row-item.sent')).toHaveLength(10);
        expect(root.querySelector('.status')!.textContent).toBe('');
    });

    it('burned → done, tin.bar asked to re-read; returned → back in the list', async () => {
        const { s, f, refreshed } = session([nft(1), nft(2)]);
        runApp(s, { storage: memStorage(), root });
        await settle();
        tiles()[0]!.click();
        tiles()[1]!.click();
        button().click();
        await settle();
        f.set(addr(1), { owner: REDEEMER, lt: '101' });
        f.set(addr(2), { owner: REDEEMER, lt: '101' });
        await settle();
        expect(root.querySelectorAll('.row-item.at_redeemer')).toHaveLength(2);
        f.set(addr(1), { owner: null, lt: '103' });
        f.set(addr(2), { owner: USER, lt: '103' });
        await vi.advanceTimersByTimeAsync(4_200); // «вернулся» подтверждается второй проверкой
        expect(root.querySelector('.row-item.burned')!.textContent!.replace(/\s/g, ' ')).toContain('+10 000 GUM');
        expect(root.querySelector('.row-item.returned')).not.toBeNull();
        expect(refreshed.sort()).toEqual([addr(1), addr(2)].sort());
        // итог сверху и «Скрыть все» (законченных — двое)
        expect(root.querySelector('.progress')!.parentElement!.textContent!.replace(/\s/g, ' ')).toContain(
            'Обменено 1 ваучер · +10 000 GUM',
        );
        const hideAll = root.querySelector<HTMLButtonElement>('.hide-all')!;
        expect(hideAll.hidden).toBe(false);
        await vi.advanceTimersByTimeAsync(3_100);
        expect(tiles().map((t) => t.querySelector('.tile-sub')!.textContent)).toEqual(['#2']);
        hideAll.click();
        expect(root.querySelectorAll('.row-item')).toHaveLength(0);
    });

    it('«вернулся» с прошлого раза, а ваучер на деле сожжён — при открытии «Готово» (06.12.2026)', async () => {
        const storage = memStorage();
        const a = session([nft(1)]);
        const app = runApp(a.s, { storage, root });
        await settle();
        tiles()[0]!.click();
        button().click();
        await settle();
        app.dispose();
        // запись прошлой версии приложения: «вернулся», а NFT сожжён
        const saved = JSON.parse(storage.getItem(`swapapp:pending:v1:${USER}`)!) as { state: string }[];
        saved[0]!.state = 'returned';
        storage.setItem(`swapapp:pending:v1:${USER}`, JSON.stringify(saved));
        a.f.set(addr(1), { owner: null, lt: '103' }, false);

        document.body.innerHTML = '<main id="app"></main>';
        root = document.getElementById('app')!;
        runApp(session([], a.f).s, { storage, root });
        await settle();
        expect(root.querySelector('.row-item.burned')).not.toBeNull();
        expect(root.querySelector('.row-item.returned')).toBeNull();
    });

    it('cancelled in the wallet — nothing hidden, selection kept', async () => {
        const { s } = session([nft(1)]);
        (s.sendTransaction as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
            Object.assign(new Error('no'), { name: 'WalletError', code: 'user_rejected' }),
        );
        runApp(s, { storage: memStorage(), root });
        await settle();
        tiles()[0]!.click();
        button().click();
        await settle();
        expect(tiles()).toHaveLength(1);
        expect(root.querySelector('.tile.selected')).not.toBeNull();
        expect(root.querySelector('.row-item')).toBeNull();
    });

    it('page reloaded while in progress — still hidden and followed', async () => {
        const storage = memStorage();
        const a = session([nft(1)]);
        const app = runApp(a.s, { storage, root });
        await settle();
        tiles()[0]!.click();
        button().click();
        await settle();
        app.dispose();

        document.body.innerHTML = '<main id="app"></main>';
        root = document.getElementById('app')!;
        const b = session([nft(1)], a.f); // tin.bar still shows it in the wallet
        runApp(b.s, { storage, root });
        await settle();
        expect(tiles()).toHaveLength(0);
        expect(root.querySelector('.row-item.sent')).not.toBeNull();
        a.f.set(addr(1), { owner: null, lt: '103' });
        await settle();
        expect(root.querySelector('.row-item.burned')).not.toBeNull();
    });

    it('not enough TON for the fee — the button explains and stays off', async () => {
        const { s } = session([nft(1), nft(2)], fakeTon({ userTon: '70000000' }));
        runApp(s, { storage: memStorage(), root });
        await settle();
        tiles()[0]!.click();
        expect(button().disabled).toBe(false);
        tiles()[1]!.click();
        expect(button().disabled).toBe(true);
        expect(root.querySelector('.bar .warn')!.textContent).toContain('0,08 TON');
    });
});
