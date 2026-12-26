/**
 * 一覧ページ共通のページング（#195）。
 *
 * 取得関数（getStories 等）は offset = (page - 1) * limit でページ単位に取得する。
 * 表示単位30件に対して limit=60 でページ指定取得すると、2ページ目で
 * 31〜60件目がどのページにも現れなくなる。そのため一覧ページでは
 * ページ指定で取得せず、先頭から累積取得してフィルタ後に表示ウィンドウを切る
 * （#194 で /pool・/invited に採用した方式の横展開）。
 */

export const LIST_PAGE_SIZE = 30;
// hidden 等のフィルタで欠けた分を埋める top-up 込みの総取得上限（#194 S6 と同じ）。
export const LIST_MAX_FETCH = 600;

/** page パラメータのサニタイズ: NaN・1未満は 1、上限は 100 でキャップ（#194 S6 と同じ）。 */
export function sanitizeListPage(raw: string | null | undefined): number {
	const page = parseInt(raw || '1', 10);
	return Number.isNaN(page) || page < 1 ? 1 : Math.min(page, 100);
}

export interface ListWindow<T> {
	/** 表示ウィンドウ（(page-1)*30 〜 page*30 件目、フィルタ後）。 */
	items: T[];
	/** フィルタ後の全件（累積取得分）。未ログイン時に60件ブロックで表示するページ用。 */
	all: T[];
	/** ウィンドウより後ろにまだ件数があるか。 */
	hasMore: boolean;
}

/**
 * 先頭から累積取得し、`keep` フィルタ後に表示ウィンドウを切る。
 *
 * `fetchPage` は取得関数を (page, limit) で呼ぶラッパ。ここでは常に page=1 で呼び、
 * limit は page*60 から始める。フィルタでウィンドウ（page*30）を満たせず、
 * まだ先がある可能性（取得件数が要求 limit に達している）場合は limit を広げて
 * 再取得する bounded な top-up を行う（総取得上限 LIST_MAX_FETCH。それでも
 * 満たなければ hasMore=false で確定する）。
 *
 * 注意: コメント系の取得関数（getBestComments 等）は内部で limit*3 件を
 * 先読みして delay フィルタ後に slice(0, limit) するため、delay 対象が多いと
 * 後方にデータがあっても返却件数が limit 未満になり、top-up が打ち止まって
 * hasMore=false になりうる（#195 レビュー nit・従来の単発取得でも同等の制限。
 * 欠落ではなく More リンクが出ない側の制限であり、将来課題として残す）。
 */
export async function fetchListWindow<T>(
	fetchPage: (page: number, limit: number) => Promise<T[]>,
	page: number,
	keep: (item: T) => boolean = () => true
): Promise<ListWindow<T>> {
	let limit = Math.min(page * LIST_PAGE_SIZE * 2, LIST_MAX_FETCH);
	let fetched = await fetchPage(1, limit);
	let filtered = fetched.filter(keep);
	while (
		filtered.length < page * LIST_PAGE_SIZE &&
		fetched.length === limit &&
		limit < LIST_MAX_FETCH
	) {
		limit = Math.min(limit * 2, LIST_MAX_FETCH);
		fetched = await fetchPage(1, limit);
		filtered = fetched.filter(keep);
	}

	return {
		items: filtered.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
		all: filtered,
		hasMore: filtered.length > page * LIST_PAGE_SIZE
	};
}
