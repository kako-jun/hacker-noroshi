/**
 * 本家 Hacker News のクリスマス仕様（#192）。
 *
 * 本家 HN は 12/25 UTC の間だけクリスマス仕様になる（コミュニティ資料
 * minimaxir/hacker-news-undocumented「Merry Christmas!」節）:
 * - トップバー（ヘッダー）が濃い赤になる
 * - 順位番号が赤・緑の交互になる（奇数 rank=赤、偶数 rank=緑）
 *
 * 判定は UTC 基準。日本時間では 12/25 09:00 〜 12/26 09:00 が該当する。
 * 設定トグルにはせず、SSR（+layout.server.ts）で評価して初期描画から切り替える。
 */

/** UTC で 12/25 かどうかを判定する純関数。 */
export function isChristmasDayUTC(date: Date): boolean {
	return date.getUTCMonth() === 11 && date.getUTCDate() === 25;
}

/**
 * クリスマス仕様の採用色（定数の正本はここ。app.css の対応クラスはこの値を写す）。
 *
 * 根拠: 本家実測（2026-12-25 13:03 JST、#199）。当初（2026-12-24、#192）は
 * 本家の正確な hex が資料で確定できず承認済みモックの実ピクセル採取値を採用していたが、
 * 12/25 UTC に本家で実色を確認できたため差し替えた。
 */
export const CHRISTMAS_HEADER_BG = '#cc1010';
export const CHRISTMAS_RANK_ODD_COLOR = '#be2828';
export const CHRISTMAS_RANK_EVEN_COLOR = '#005a00';

/**
 * 順位番号に付ける色クラス名を返す。
 * クリスマスでない時、または rank が無い（順位番号を出さない一覧）時は空文字＝何も変えない。
 */
export function christmasRankClass(
	rank: number | null | undefined,
	christmas: boolean
): string {
	if (!christmas || rank === null || rank === undefined) return '';
	return rank % 2 === 1 ? 'christmas-rank-odd' : 'christmas-rank-even';
}
