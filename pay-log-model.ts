import { createTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
import prices from "./pay-log-prices.json";
import { isCustomerServicePayTime, type CustomerServicePayLog, type CustomerServicePayRole, type CustomerServicePayRow } from "../../packages/hoyo-client/customer-service-pay-log.ts";

const $t = createTranslator("zzz", messageCatalog.messages);
export type ZzzPayCurrency = keyof typeof prices;
export const zzzPayCurrencies = Object.keys(prices) as ZzzPayCurrency[];
export const defaultZzzPayCurrency: ZzzPayCurrency = "JPY";
const aliases: Readonly<Record<string, ZzzPayCurrency>> = { 日元: "JPY", 日圆: "JPY", 日本: "JPY", 美元: "USD", 美金: "USD", 美国: "USD", 欧元: "EUR", 韩元: "KRW", 印尼盾: "IDR", 菲律宾比索: "PHP", 巴西雷亚尔: "BRL", 卢布: "RUB", 港币: "HKD", 港元: "HKD", 新台币: "TWD", 台币: "TWD", 泰铢: "THB", 土耳其里拉: "TRY", 马币: "MYR", 新加坡元: "SGD", 英镑: "GBP", 澳元: "AUD" };
export function zzzPayCurrency(input: string): ZzzPayCurrency | undefined {
  const key = input.normalize("NFKC").trim().toUpperCase();
  return Object.hasOwn(prices, key) ? key as ZzzPayCurrency : aliases[key];
}
const invalid = () => new TypeError("zzz-pay-log-invalid");
function object(value: unknown): Record<string, unknown> | undefined { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined; }
export function parseZzzPayLog(value: unknown, role: CustomerServicePayRole): CustomerServicePayLog {
  const data = object(value);
  if (!data || role.game !== "zzz" || data.game !== role.game || data.version !== 2 || data.uid !== role.uid || data.region !== role.region || data.gameBiz !== role.gameBiz ||
      !Number.isSafeInteger(data.updated) || Number(data.updated) < 0 || !Array.isArray(data.rows) || data.rows.length > 20_000) throw invalid();
  const seen = new Set<string>();
  const rows = data.rows.map((value): CustomerServicePayRow => {
    const row = object(value);
    if (!row || typeof row.key !== "string" || row.key.length > 1024 || seen.has(row.key) || !["income", "pass", "gift"].includes(String(row.kind)) ||
        !row.key.startsWith(`${row.kind}:`) || !isCustomerServicePayTime(row.time) || typeof row.label !== "string" || row.label.length > 256 || /[\p{Cc}\p{Cf}]/u.test(row.label) ||
        !Number.isSafeInteger(row.amount) || Math.abs(Number(row.amount)) > 999_999_999_999) throw invalid();
    seen.add(row.key);
    return { key: row.key, kind: row.kind as CustomerServicePayRow["kind"], time: row.time, label: row.label, amount: Number(row.amount) };
  });
  return { version: 2, ...role, updated: Number(data.updated), rows };
}
export function mergeZzzPayLog(previous: unknown, fetched: CustomerServicePayLog): CustomerServicePayLog {
  const current = parseZzzPayLog(fetched, fetched), rows = new Map<string, CustomerServicePayRow>();
  if (previous !== undefined && previous !== null) for (const row of parseZzzPayLog(previous, fetched).rows) rows.set(row.key, row);
  for (const row of current.rows) {
    const saved = rows.get(row.key);
    if (saved && JSON.stringify(saved) !== JSON.stringify(row)) throw invalid();
    rows.set(row.key, row);
  }
  return parseZzzPayLog({ ...current, rows: [...rows.values()].sort((a, b) => a.time.localeCompare(b.time) || a.key.localeCompare(b.key)) }, fetched);
}
const amounts = [[60, 120], [300, 330, 600], [980, 1090, 1960], [1980, 2240, 3960], [3280, 3880, 6560], [6480, 8080, 12960]] as const;
const cnPrices = [6, 30, 98, 198, 328, 648, 30, 68, 128];
const topup = /^(?:充值|购买获取|购买获得|直接购买|菲林底片充值|充值(?:获得|获取)菲林底片|儲值|直接購買|購買獲得|チャージ|購入|直接購入|Top[ -]?Up|Direct Purchase|Purchase|Purchased)$/iu;
const month = /绳网会员|繩網會員|インターノット会員|Inter-Knot Membership/iu;
const pass = [/成长计划|成長計劃|成長計畫|成長プラン|Growth Plan/iu, /典藏计划|典藏計劃|典藏計畫|プレミアムプラン|Premium Plan/iu];
const upgrade = /计划升级|計劃升級|計畫升級|Plan Upgrade/iu;
const excluded = /赠送|贈送|补偿|補償|退款|返还|返還|退还|奖励|獎勵|每日|补发|返金|refund|compensation|bonus|free/iu;
const gifts = [/^(?:丽都迎新|麗都迎新)(?:礼盒|禮盒)?$|^ウェルカム・エリーギフトボックス$|^Eridu Welcome Gift$/iu, /^(?:诚挚邀约|誠摯邀約)(?:礼盒|禮盒)?$|^真摯なる招待ギフトボックス$/iu, /^(?:青睐邀约|青睞邀約)(?:礼盒|禮盒)?$|^熱望の招待ギフトボックス$|^Favored Invitation Gift$/iu, /^(?:独家邀约|獨家邀約)(?:礼盒|禮盒)?$|^独占招待ギフトボックス$|^Exclusive Invitation Gift$/iu, /^(?:盛景邀约|盛景邀約)(?:限定)?(?:礼盒|禮盒)$|^Grand Vista Invitation Limited Gift$/iu];
export function classifyZzzPayRow(row: CustomerServicePayRow, currency: ZzzPayCurrency | "CNY") {
  const market = currency === "CNY" ? undefined : prices[currency], values = market?.prices ?? cnPrices;
  const label = row.label.normalize("NFKC").replace(/[「」『』“”]/gu, "").trim();
  if (excluded.test(label)) return;
  if (row.kind === "gift") {
    if (!market || !("gifts" in market)) return;
    const index = gifts.findIndex(pattern => pattern.test(label.replace(/^(?:购买|購買)/u, "")));
    const price = index < 0 ? undefined : (market.gifts as readonly number[])[index];
    return price ? { product: `gift:${index}`, name: label, minor: Math.round(price * 100) } : undefined;
  }
  if (row.kind === "pass") {
    if (upgrade.test(label) || /进阶|進階|升级|升級|补差|補差|升档|アップグレード|upgrade/iu.test(label)) {
      const price = market && "upgrade" in market ? market.upgrade : undefined;
      return typeof price === "number" && price > 0 && upgrade.test(label) ? { product: "upgrade", name: $t("pay-log.product.upgrade.zzz"), minor: Math.round(price * 100) } : undefined;
    }
    const index = pass.findIndex(pattern => pattern.test(label));
    return index < 0 ? undefined : { product: `pass:${index}`, name: $t(index ? "pay-log.product.premium.zzz" : "pay-log.product.pass.zzz"), minor: Math.round(values[index + 7]! * 100) };
  }
  if (row.amount <= 0) return;
  if (row.amount === 300 && month.test(label)) return { product: "month", name: $t("pay-log.product.month.zzz"), minor: Math.round(values[6]! * 100) };
  const index = amounts.findIndex(values => (values as readonly number[]).includes(row.amount));
  return index < 0 || !topup.test(label) ? undefined : { product: `tier:${index}`, name: $t("pay-log.product.tier", { amount: amounts[index]![0], unit: $t("pay-log.unit.zzz") }), minor: Math.round(values[index]! * 100) };
}
export function summarizeZzzPayLog(data: CustomerServicePayLog, code = defaultZzzPayCurrency) {
  const ledger = parseZzzPayLog(data, data), overseas = ledger.gameBiz.endsWith("_global");
  if (!Object.hasOwn(prices, code)) throw invalid();
  const currency = overseas ? code : "CNY", months = new Map<string, number>();
  let totalMinor = 0, amount = 0, unknown = 0;
  const entries = [...ledger.rows].reverse().map(row => {
    if (row.kind === "income" && row.amount > 0) amount += row.amount;
    const product = classifyZzzPayRow(row, currency);
    if (product) { totalMinor += product.minor; months.set(row.time.slice(0, 7), (months.get(row.time.slice(0, 7)) ?? 0) + product.minor); }
    else if (row.kind !== "income" || row.amount > 0) unknown++;
    if (![totalMinor, amount].every(Number.isSafeInteger)) throw invalid();
    return { ...row, product };
  });
  return { uid: ledger.uid, updated: ledger.updated, entries, totalMinor, amount, unknown, currency, overseas, months: [...months].sort(([a], [b]) => a.localeCompare(b)), source: overseas ? prices[code].source.url : undefined };
}
export function formatZzzPayMinor(minor: number, currency: string) {
  if (!Number.isSafeInteger(minor) || minor < 0) throw invalid();
  return new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100) + ` ${currency}`;
}
export function zzzPayLogText(data: CustomerServicePayLog, code = defaultZzzPayCurrency, page = 1, profileId = 1) {
  const summary = summarizeZzzPayLog(data, code), pages = Math.max(1, Math.ceil(summary.entries.length / 12));
  if (!Number.isSafeInteger(page) || page < 1 || page > pages) return $t("pay-log.invalid-page", { pages });
  const unit = $t("pay-log.unit.zzz");
  const rows = summary.entries.slice((page - 1) * 12, page * 12).map(row => $t("pay-log.row", { time: row.time, label: row.product?.name || row.label || $t("pay-log.no-price"), amount: row.amount, unit, price: row.product ? formatZzzPayMinor(row.product.minor, summary.currency) : $t("pay-log.no-price") }));
  return [$t("pay-log.title", { game: $t("pay-log.name.zzz"), uid: summary.uid }), $t("pay-log.summary", { paid: formatZzzPayMinor(summary.totalMinor, summary.currency).replace(` ${summary.currency}`, ""), currency: summary.currency, amount: summary.amount, unit }),
    $t("pay-log.page", { page, pages, count: summary.entries.length }), ...rows, !rows.length && $t("pay-log.no-rows"), summary.unknown > 0 && $t("pay-log.unknown", { count: summary.unknown }),
    $t("pay-log.estimate"), summary.overseas && $t("pay-log.international-estimate"), summary.source && $t("pay-log.source", { url: summary.source }),
    page < pages && $t("pay-log.next", { command: "#绝区零充值记录", page: page + 1, profile: `档案${profileId}` })].filter(Boolean).join("\n");
}
