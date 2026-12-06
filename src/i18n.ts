// All UI texts. Add a language: a new key with the same fields; `pickLang` chooses it by prefix.
import type { Block } from './voucher/logic';

const en = {
    lang: 'en',
    title: 'Vouchers → GUM',
    subtitle: 'Exchange your Gumcoin vouchers for GUM. The voucher is burned, GUM come to your wallet in a few seconds.',
    openInTinbar: 'Open in tin.bar',
    onlyInTinbar: 'This app works inside tin.bar: your wallet and transfers go through it.',
    pool: 'Available in the pool',
    redeemed: (n: string) => `Exchanged so far: ${n}`,
    signInHint: 'Sign in with your wallet to see your vouchers.',
    signIn: 'Sign in',
    loading: 'Loading…',
    myVouchers: 'My vouchers',
    noVouchers: 'There are no Gumcoin vouchers in this wallet.',
    selectAll: 'Select all',
    clear: 'Clear',
    maxSelected: (n: number) => `Up to ${n} vouchers at once.`,
    parts: (n: number, per: number) => `${n} signatures: your wallet signs up to ${per} vouchers at a time.`,
    confirmPart: (i: number, n: number) => `Signature ${i} of ${n}: confirm in the tin.bar window and in your wallet…`,
    sentOf: (done: number, all: number) => `Sent ${done} of ${all}; the rest are still selected.`,
    vouchers: (n: number) => `${n} ${n === 1 ? 'voucher' : 'vouchers'}`,
    redeemBtn: (what: string, gum: string) => `Exchange ${what} · ${gum} GUM`,
    pickHint: 'Tap the vouchers you want to exchange.',
    fee: (ton: string) => `${ton} TON is the network fee, it is not returned. If a voucher cannot be exchanged, it comes back to your wallet.`,
    blocks: {
        on_sale: 'On sale on tin.bar — remove the listing to exchange it',
        unknown_kind: 'This voucher is not accepted',
        not_ready: 'The exchange is not available yet',
        paused: 'The exchange is paused for now',
        unavailable: 'The exchange is temporarily unavailable',
        pool_empty: 'Not enough GUM in the pool right now',
        low_ton: 'Not enough TON for the network fee',
    } satisfies Record<Block, string>,
    lowTon: (need: string) => `You need at least ${need} TON on your wallet for the network fee.`,
    recent: 'Recent exchanges',
    summaryDone: (vouchers: string, gum: string) => `Exchanged ${vouchers} · +${gum} GUM`,
    summaryOnWay: (n: number) => `on the way: ${n}`,
    hideAll: 'Hide all',
    states: {
        sent: 'Sent, waiting for the network…',
        at_redeemer: 'The contract got the voucher, sending GUM…',
        burned: (gum: string) => `Done: +${gum} GUM`,
        returned: 'The voucher came back to your wallet: the exchange is not available right now. Try again later.',
        not_sent: 'The transfer did not reach the network. The voucher is still in your wallet.',
        stuck: 'The voucher is at the contract but was not processed. Please contact support with the NFT link.',
        timeout: 'No answer yet. Check your wallet history.',
    },
    nftLink: 'NFT',
    dismiss: 'Hide',
    confirm: 'Confirm in the tin.bar window and in your wallet…',
    rejected: 'Cancelled.',
    busy: 'Another transfer is waiting for confirmation.',
    mismatch: 'Another wallet is connected than the one you signed in with on tin.bar.',
    error: 'Error:',
    retry: 'Retry',
};
const ru: typeof en = {
    lang: 'ru',
    title: 'Ваучеры → GUM',
    subtitle: 'Обменяйте ваучеры Gumcoin на GUM. Ваучер сжигается, GUM приходят на кошелёк за несколько секунд.',
    openInTinbar: 'Открыть в tin.bar',
    onlyInTinbar: 'Это приложение работает внутри tin.bar: кошелёк и переводы — через него.',
    pool: 'Доступно в пуле',
    redeemed: (n: string) => `Уже обменяно: ${n}`,
    signInHint: 'Войдите кошельком, чтобы увидеть свои ваучеры.',
    signIn: 'Войти',
    loading: 'Загрузка…',
    myVouchers: 'Мои ваучеры',
    noVouchers: 'В этом кошельке нет ваучеров Gumcoin.',
    selectAll: 'Выбрать все',
    clear: 'Сбросить',
    maxSelected: (n: number) => `Не больше ${n} ваучеров за раз.`,
    parts: (n: number, per: number) =>
        `${n} ${ruPlural(n, 'подпись', 'подписи', 'подписей')}: кошелёк подписывает до ${per} ${ruPlural(per, 'ваучера', 'ваучеров', 'ваучеров')} за раз.`,
    confirmPart: (i: number, n: number) => `Подпись ${i} из ${n}: подтвердите в окне tin.bar и в кошельке…`,
    sentOf: (done: number, all: number) => `Отправлено ${done} из ${all}, остальные по-прежнему выбраны.`,
    vouchers: (n: number) => `${n} ${ruPlural(n, 'ваучер', 'ваучера', 'ваучеров')}`,
    redeemBtn: (what: string, gum: string) => `Обменять ${what} · ${gum} GUM`,
    pickHint: 'Нажмите на ваучеры, которые хотите обменять.',
    fee: (ton: string) => `${ton} TON — комиссия сети, она не возвращается. Если ваучер нельзя обменять, он вернётся в кошелёк.`,
    blocks: {
        on_sale: 'Продаётся на tin.bar — снимите с продажи, чтобы обменять',
        unknown_kind: 'Этот ваучер не принимается',
        not_ready: 'Обмен пока недоступен',
        paused: 'Обмен временно приостановлен',
        unavailable: 'Обмен временно недоступен',
        pool_empty: 'Сейчас в пуле не хватает GUM',
        low_ton: 'Не хватает TON на комиссию сети',
    },
    lowTon: (need: string) => `Для комиссии сети на кошельке нужно не меньше ${need} TON.`,
    recent: 'Последние обмены',
    summaryDone: (vouchers: string, gum: string) => `Обменено ${vouchers} · +${gum} GUM`,
    summaryOnWay: (n: number) => `в пути: ${n}`,
    hideAll: 'Скрыть все',
    states: {
        sent: 'Отправлен, ждём сеть…',
        at_redeemer: 'Контракт получил ваучер, отправляет GUM…',
        burned: (gum: string) => `Готово: +${gum} GUM`,
        returned: 'Ваучер вернулся в кошелёк: обмен сейчас недоступен. Попробуйте позже.',
        not_sent: 'Перевод не попал в сеть. Ваучер по-прежнему в кошельке.',
        stuck: 'Ваучер у контракта, но не обработан. Напишите в поддержку и приложите ссылку на NFT.',
        timeout: 'Ответа пока нет. Проверьте историю кошелька.',
    },
    nftLink: 'NFT',
    dismiss: 'Скрыть',
    confirm: 'Подтвердите в окне tin.bar и в кошельке…',
    rejected: 'Отменено.',
    busy: 'Предыдущий перевод ещё ждёт подтверждения.',
    mismatch: 'Подключён другой кошелёк, не тот, которым вы вошли на tin.bar.',
    error: 'Ошибка:',
    retry: 'Повторить',
};

function ruPlural(n: number, one: string, few: string, many: string): string {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
}

export type Texts = typeof en;
const LANGS: Record<string, Texts> = { en, ru };

export const pickLang = (lang: string): Texts => LANGS[lang.toLowerCase().slice(0, 2)] ?? en;
