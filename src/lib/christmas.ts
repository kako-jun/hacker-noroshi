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
 * 根拠: 本家の正確な hex は資料（hacker-news-undocumented 等）では確定できなかったため、
 * 承認済みモック（noroshi-christmas-mock2.png）の実ピクセルから採取した値を採用した
 * （2026-12-24、#192）。本家の実色が将来判明したらこの定数と app.css を合わせて直す。
 */
export const CHRISTMAS_HEADER_BG = '#8b0000';
export const CHRISTMAS_RANK_ODD_COLOR = '#c80000';
export const CHRISTMAS_RANK_EVEN_COLOR = '#008000';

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
