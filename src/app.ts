// The exchange page: vouchers of the signed-in wallet → select → transfers of as many vouchers as the wallet
// signs at once (v4 — 4, W5 — up to 32) → follow each voucher until GUM arrive (or it comes back).
// Data: tin.bar only (NFT list, its warehouse for contract state).
import { Address } from '@ton/core';
import { COLLECTION_ADDRESS, EXPLORER, GUM_DECIMALS, REDEEMER_ADDRESS, VOUCHER_KINDS } from './config';
import { pickLang } from './i18n';
import type { Nft } from './tin/api';
import { WalletError, type Session } from './tin/session';
import { getDenomination, getNftData, getRedeemerState, kindOfContent } from './voucher/chain';
import {
    amountOf,
    batches,
    fmtUnits,
    MAX_SELECTED,
    poolBlock,
    selectionBlock,
    tonNeeded,
    voucherBlock,
    type Pool,
    type Voucher,
} from './voucher/logic';
import { buildRedeemMessage, REDEEM_TX_AMOUNT } from './voucher/payload';
import { hidesVoucher, isFinal, loadPending, safeStorage, savePending, type PendingRec, type PendingState } from './voucher/pending';
import { trackVoucher, type TrackOptions, type Tracker } from './voucher/track';

/** NFT pages of the wallet to read (100 each). */
const MAX_PAGES = 10;
/** tin.bar pushes changes of 10 accounts per app: vouchers beyond these are checked slowly. */
const LIVE_WATCHES = 8;
/** Slow checks of all followed vouchers together — not more often (2 requests each; tin.bar allows 120 a minute). */
const SLOW_CHECKS_PER_MIN = 24;

export interface AppOptions {
    storage?: Storage | null;
    now?: () => number;
    track?: Partial<TrackOptions>;
    root?: HTMLElement;
}

const $ = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
};

const toRaw = (a: string): string => Address.parse(a).toRawString().toLowerCase();

export function toVoucher(n: Nft): Voucher {
    return {
        address: n.address,
        raw: n.raw.toLowerCase(),
        index: BigInt(n.index),
        name: n.name ?? `#${n.index}`,
        image: n.media.thumb ?? n.media.large,
        kind: kindOfContent(n.content, VOUCHER_KINDS),
        onSale: !!n.sale,
    };
}

export function runApp(s: Session, opts: AppOptions = {}) {
    const T = pickLang(s.lang);
    const storage = opts.storage === undefined ? safeStorage() : opts.storage;
    const now = opts.now ?? Date.now;
    const redeemerRaw = toRaw(REDEEMER_ADDRESS);
    const gum = (u: bigint) => fmtUnits(u, GUM_DECIMALS, T.lang, 2);
    const ton = (u: bigint) => fmtUnits(u, 9, T.lang, 3);

    // ---------- state ----------
    let pool: Pool | null = null;
    let poolError: string | null = null;
    let vouchers: Voucher[] | null = null; // null — loading
    let listError: string | null = null;
    let userTon: bigint | null = null;
    let pending: PendingRec[] = [];
    let wallet: string | null = null; // the wallet the state belongs to
    let started = false;
    let sending = false;
    let generation = 0; // bumps on wallet change: late answers of the old wallet are dropped
    const selected = new Set<string>();
    const trackers = new Map<string, Tracker>();

    // ---------- layout ----------
    const root = opts.root ?? document.getElementById('app')!;
    const header = $('header', 'head');
    const logo = $('img', 'logo');
    logo.src = './icon.png';
    logo.alt = '';
    const headText = $('div');
    headText.append($('h1', '', T.title), $('p', 'muted', T.subtitle));
    header.append(logo, headText);

    const poolBox = $('section', 'card pool');
    const guestBox = $('section', 'card');
    const signInBtn = $('button', 'btn', T.signIn);
    guestBox.append($('p', 'muted', T.signInHint), signInBtn);
    signInBtn.onclick = () => s.connect().catch(showError);

    const progressBox = $('section', 'card');
    const progressList = $('div', 'progress');
    const progressHead = $('div', 'list-head');
    const hideAllBtn = $('button', 'link-btn hide-all', T.hideAll);
    progressHead.append($('h2', '', T.recent), hideAllBtn);
    const progressSummary = $('p', 'small');
    progressBox.append(progressHead, progressSummary, progressList);
    // «Скрыть все» — только законченные: те, что ещё в пути, остаются (их итог ещё придёт)
    hideAllBtn.onclick = () => {
        pending = pending.filter((p) => !isFinal(p.state));
        persist();
        render();
    };

    const listBox = $('section', 'card');
    const listHead = $('div', 'list-head');
    const selectAllBtn = $('button', 'link-btn select-all', T.selectAll);
    listHead.append($('h2', '', T.myVouchers), selectAllBtn);
    const grid = $('div', 'grid');
    const listNote = $('p', 'muted small');
    listBox.append(listHead, grid, listNote);

    const status = $('p', 'status');
    const bar = $('div', 'bar');
    const redeemBtn = $('button', 'btn wide');
    const barNote = $('p', 'small muted');
    bar.append(status, redeemBtn, barNote);

    root.replaceChildren(header, poolBox, guestBox, progressBox, listBox, bar);

    // ---------- tiles (kept between renders: images do not blink) ----------
    const tiles = new Map<string, { el: HTMLButtonElement; amount: HTMLElement; why: HTMLElement }>();
    function tile(v: Voucher) {
        let t = tiles.get(v.raw);
        if (!t) {
            const el = $('button', 'tile');
            el.type = 'button';
            const img = $('img');
            img.alt = '';
            img.loading = 'lazy';
            if (v.image) img.src = v.image;
            const mark = $('span', 'mark', '✓');
            const amount = $('span', 'tile-name');
            const why = $('span', 'tile-why small');
            el.title = v.name;
            el.append(img, mark, amount, $('span', 'tile-sub', `#${v.index}`), why);
            el.onclick = () => toggle(v);
            t = { el, amount, why };
            tiles.set(v.raw, t);
        }
        const block = voucherBlock(v, pool);
        const amount = amountOf(v, pool);
        t.amount.textContent = amount ? `${gum(amount)} GUM` : v.name;
        t.why.textContent = block && pool ? T.blocks[block] : '';
        t.el.classList.toggle('blocked', !!block && !!pool);
        t.el.classList.toggle('selected', selected.has(v.raw));
        t.el.setAttribute('aria-pressed', String(selected.has(v.raw)));
        return t.el;
    }

    const visible = (): Voucher[] =>
        (vouchers ?? []).filter((v) => !pending.some((p) => p.raw === v.raw && hidesVoucher(p.state)));
    const chosen = (): Voucher[] => visible().filter((v) => selected.has(v.raw));

    function toggle(v: Voucher) {
        if (sending) return;
        setStatus('');
        if (selected.has(v.raw)) selected.delete(v.raw);
        else if (voucherBlock(v, pool)) return;
        else if (selected.size >= MAX_SELECTED) setStatus(T.maxSelected(MAX_SELECTED), 'warn');
        else selected.add(v.raw);
        render();
    }

    selectAllBtn.onclick = () => {
        if (sending) return;
        setStatus('');
        if (selected.size) selected.clear();
        else {
            const free = visible().filter((v) => !voucherBlock(v, pool));
            for (const v of free.slice(0, MAX_SELECTED)) selected.add(v.raw);
            if (free.length > MAX_SELECTED) setStatus(T.maxSelected(MAX_SELECTED), 'warn');
        }
        render();
    };

    // ---------- render ----------
    function render() {
        document.documentElement.dataset.theme = s.scheme;

        poolBox.replaceChildren();
        if (pool) {
            const line = $('div', 'pool-line');
            line.append($('span', 'muted', T.pool), $('strong', '', `${gum(pool.state.gumBalance)} GUM`));
            poolBox.append(line);
            const b = poolBlock(pool);
            if (b) poolBox.append($('span', 'badge warn', T.blocks[b]));
            else if (pool.state.redeemedCount > 0n) {
                poolBox.append($('span', 'muted small', T.redeemed(new Intl.NumberFormat(T.lang).format(pool.state.redeemedCount))));
            }
        } else if (poolError) {
            const retry = $('button', 'link-btn', T.retry);
            retry.onclick = () => void loadPool();
            poolBox.append($('span', 'err small', `${T.error} ${poolError}`), retry);
        } else poolBox.append($('span', 'muted', T.loading));

        guestBox.hidden = !!s.wallet;
        progressBox.hidden = !pending.length;
        progressList.replaceChildren(...pending.map(progressRow));
        const done = pending.filter((p) => p.state === 'burned');
        const onWay = pending.filter((p) => !isFinal(p.state)).length;
        const parts = [
            done.length ? T.summaryDone(T.vouchers(done.length), gum(done.reduce((a, p) => a + BigInt(p.amount), 0n))) : '',
            onWay ? T.summaryOnWay(onWay) : '',
        ].filter(Boolean);
        progressSummary.textContent = parts.join(' · ');
        progressSummary.className = done.length ? 'small ok' : 'small muted';
        progressSummary.hidden = !parts.length;
        hideAllBtn.hidden = pending.filter((p) => isFinal(p.state)).length < 2;

        listBox.hidden = !s.wallet;
        const list = visible();
        // a voucher that left the list cannot stay selected
        for (const raw of [...selected]) if (!list.some((v) => v.raw === raw)) selected.delete(raw);
        if (vouchers === null) grid.replaceChildren($('p', 'muted', listError ? `${T.error} ${listError}` : T.loading));
        else if (!list.length) grid.replaceChildren($('p', 'muted', T.noVouchers));
        else grid.replaceChildren(...list.map(tile));
        if (listError && vouchers === null) {
            const retry = $('button', 'link-btn', T.retry);
            retry.onclick = () => void loadVouchers();
            grid.append(retry);
        }
        const free = list.filter((v) => !voucherBlock(v, pool)).length;
        selectAllBtn.hidden = free < 2;
        selectAllBtn.textContent = selected.size ? T.clear : T.selectAll;
        listNote.textContent = list.length ? T.pickHint : '';

        const pick = chosen();
        bar.hidden = !s.wallet || !pick.length;
        if (pick.length) {
            const sum = pick.reduce((a, v) => a + amountOf(v, pool), 0n);
            const block = selectionBlock(pick, pool, userTon, s.maxMessages);
            const parts = batches(pick, s.maxMessages).length;
            redeemBtn.textContent = T.redeemBtn(T.vouchers(pick.length), gum(sum));
            redeemBtn.disabled = sending || !!block;
            barNote.textContent =
                block === 'low_ton'
                    ? T.lowTon(ton(tonNeeded(pick.length, parts)))
                    : block
                      ? T.blocks[block]
                      : [parts > 1 ? T.parts(parts, s.maxMessages) : '', T.fee(ton(REDEEM_TX_AMOUNT * BigInt(pick.length)))]
                            .filter(Boolean)
                            .join(' ');
            barNote.className = block ? 'small warn' : 'small muted';
        }
    }

    function progressRow(p: PendingRec): HTMLElement {
        const row = $('div', `row-item ${p.state}`);
        const img = $('img');
        img.alt = '';
        if (p.image) img.src = p.image;
        const text = $('div', 'row-text');
        const st = p.state;
        const msg = st === 'burned' ? T.states.burned(gum(BigInt(p.amount))) : T.states[st];
        text.append($('span', 'tile-name', p.name), $('span', `small ${stateClass(st)}`, msg));
        row.append(img, text);
        if (st === 'stuck' || st === 'timeout' || st === 'sent' || st === 'at_redeemer') {
            const a = $('a', 'link-btn small', T.nftLink);
            a.href = `${EXPLORER}/${p.nft}`;
            a.onclick = (e) => {
                e.preventDefault();
                s.openLink(a.href).catch(showError);
            };
            row.append(a);
        }
        if (isFinal(st)) {
            const x = $('button', 'link-btn small', T.dismiss);
            x.onclick = () => {
                pending = pending.filter((r) => r !== p);
                persist();
                render();
            };
            row.append(x);
        }
        return row;
    }

    const stateClass = (st: PendingState) =>
        st === 'burned' ? 'ok' : st === 'stuck' ? 'err' : st === 'returned' || st === 'not_sent' || st === 'timeout' ? 'warn' : 'muted';

    function setStatus(text: string, kind: '' | 'ok' | 'warn' | 'err' = '') {
        status.className = `status ${kind}`;
        status.textContent = text;
    }

    function showError(e: unknown) {
        const code = e instanceof WalletError ? e.code : 'internal';
        if (code === 'user_rejected') setStatus(T.rejected, 'warn');
        else if (code === 'busy') setStatus(T.busy, 'warn');
        else if (code === 'wallet_mismatch') setStatus(T.mismatch, 'err');
        else setStatus(`${T.error} ${(e as Error).message}`, 'err');
        bar.hidden = false;
    }

    // ---------- data ----------
    async function loadPool() {
        const g = generation;
        try {
            const [state, account, ...amounts] = await Promise.all([
                getRedeemerState(s.ton, REDEEMER_ADDRESS),
                s.ton.account(REDEEMER_ADDRESS),
                ...VOUCHER_KINDS.map((k) => getDenomination(s.ton, REDEEMER_ADDRESS, k)),
            ]);
            if (g !== generation) return;
            pool = { state, ton: BigInt(account.balance), amounts: new Map(VOUCHER_KINDS.map((k, i) => [k, amounts[i]!])) };
            poolError = null;
        } catch (e) {
            if (g !== generation) return;
            poolError = (e as Error).message;
        }
        render();
    }

    async function loadUserTon() {
        const g = generation;
        if (!s.wallet) return;
        try {
            const acc = await s.ton.account(s.wallet);
            if (g === generation) userTon = BigInt(acc.balance);
        } catch {
            if (g === generation) userTon = null; // unknown: the wallet itself will refuse if TON is short
        }
        render();
    }

    async function loadVouchers() {
        const g = generation;
        if (!s.wallet) return;
        listError = null;
        try {
            const all: Voucher[] = [];
            let cursor: string | undefined;
            for (let page = 0; page < MAX_PAGES; page++) {
                const r = await s.nft.mine({ collection: COLLECTION_ADDRESS, limit: 100, ...(cursor ? { cursor } : {}) });
                all.push(...r.items.map(toVoucher));
                if (!r.cursor) break;
                cursor = r.cursor;
            }
            // tin.bar did not know the content: ask the NFT itself (exactly what the redeemer checks)
            await Promise.all(
                all
                    .filter((v) => !v.kind)
                    .map(async (v) => {
                        const d = await getNftData(s.ton, v.address).catch(() => null);
                        if (d && (VOUCHER_KINDS as readonly string[]).includes(d.contentSuffix)) v.kind = d.contentSuffix;
                    }),
            );
            if (g !== generation) return;
            vouchers = all.sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : 0));
            // records of vouchers that tin.bar no longer shows and that are done — nothing to hide any more
            pending = pending.filter((p) => !(p.state === 'burned' && !all.some((v) => v.raw === p.raw) && now() - p.at > 60_000));
            persist();
        } catch (e) {
            if (g !== generation) return;
            listError = (e as Error).message;
            vouchers = null;
        }
        render();
    }

    const persist = () => wallet && savePending(storage, wallet, pending);

    // ---------- redeem ----------
    function follow(rec: PendingRec) {
        if (!wallet || trackers.has(rec.raw) || isFinal(rec.state)) return;
        const g = generation;
        const followed = trackers.size + 1;
        const t = trackVoucher(
            s.ton,
            rec,
            (st) => {
                if (g !== generation) return;
                rec.state = st;
                persist();
                render();
                if (isFinal(st)) {
                    trackers.delete(rec.raw);
                    // tin.bar re-reads the NFT now: the list and other apps see the new owner at once
                    s.nft.refresh(rec.nft).catch(() => {});
                    void loadPool();
                    void loadUserTon();
                    if (st !== 'burned') setTimeout(() => void loadVouchers(), 3_000);
                }
            },
            {
                userRaw: toRaw(wallet),
                redeemerRaw,
                now,
                watch: followed <= LIVE_WATCHES,
                pollMs: Math.max(15_000, Math.ceil((followed * 60_000) / SLOW_CHECKS_PER_MIN)),
                ...opts.track,
            },
        );
        trackers.set(rec.raw, t);
    }

    /** One transfer (one signature): its vouchers leave the list and are followed. */
    async function sendPart(part: Voucher[]): Promise<void> {
        // lt before sending: tells "processed and came back" from "not processed yet"
        const lts = await Promise.all(part.map((v) => s.ton.account(v.address).then((a) => a.lastTxLt, () => null)));
        const validUntil = Math.floor(now() / 1000) + 300;
        const qid = BigInt(now());
        await s.sendTransaction({
            validUntil,
            messages: part.map((v, i) => buildRedeemMessage(v.address, REDEEMER_ADDRESS, qid + BigInt(i))),
        });
        const at = now();
        const recs: PendingRec[] = part.map((v, i) => ({
            nft: v.address,
            raw: v.raw,
            name: v.name,
            image: v.image,
            amount: amountOf(v, pool).toString(),
            ltBefore: lts[i] ?? null,
            at,
            validUntil,
            state: 'sent',
        }));
        pending = [...recs, ...pending.filter((p) => !recs.some((r) => r.raw === p.raw))];
        for (const v of part) selected.delete(v.raw);
        persist();
        recs.forEach(follow);
    }

    redeemBtn.onclick = async () => {
        const pick = chosen();
        if (sending || !pick.length || !wallet || selectionBlock(pick, pool, userTon, s.maxMessages)) return;
        const g = generation;
        const parts = batches(pick, s.maxMessages);
        sending = true;
        let done = 0;
        try {
            for (const [i, part] of parts.entries()) {
                setStatus(parts.length > 1 ? T.confirmPart(i + 1, parts.length) : T.confirm);
                render();
                await sendPart(part);
                if (g !== generation) return;
                done += part.length;
            }
            setStatus('');
        } catch (e) {
            if (g !== generation) return;
            showError(e);
            // part of the selection is on its way: say how much, the rest stays selected
            if (done) setStatus(`${status.textContent} ${T.sentOf(done, pick.length)}`, 'warn');
        } finally {
            sending = false;
            render();
        }
    };

    /**
     * "Came back" records from an earlier visit: look again — an older app version could show
     * "came back" for a voucher that was in fact redeemed (06.12.2026: an answer from before the
     * change was read right after it).
     */
    function recheckReturned() {
        const g = generation;
        for (const p of pending.filter((r) => r.state === 'returned')) {
            getNftData(s.ton, p.nft)
                .then((d) => {
                    if (g !== generation || !d.burned) return;
                    p.state = 'burned';
                    persist();
                    render();
                })
                .catch(() => {});
        }
    }

    // ---------- wallet ----------
    function start() {
        if (started && s.wallet === wallet) {
            render(); // theme changed
            return;
        }
        started = true;
        generation++;
        for (const t of trackers.values()) t.stop();
        trackers.clear();
        selected.clear();
        setStatus('');
        wallet = s.wallet;
        vouchers = null;
        userTon = null;
        pending = wallet ? loadPending(storage, wallet, now()) : [];
        render();
        void loadPool();
        if (wallet) {
            pending.forEach(follow);
            recheckReturned();
            void loadVouchers();
            void loadUserTon();
        }
    }

    s.onChange(start);
    start();
    return {
        /** For tests: stop the trackers. */
        dispose() {
            generation++;
            for (const t of trackers.values()) t.stop();
            trackers.clear();
        },
    };
}
