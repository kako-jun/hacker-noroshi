import { describe, it, expect } from 'vitest';
import {
	isChristmasDayUTC,
	christmasRankClass,
	CHRISTMAS_HEADER_BG,
	CHRISTMAS_RANK_ODD_COLOR,
	CHRISTMAS_RANK_EVEN_COLOR
} from '../../src/lib/christmas';

/**
 * 本家 HN のクリスマス仕様（#192）の日付判定。
 * 判定は UTC で 12/25 の間だけ true。日本時間では 12/25 09:00 〜 12/26 09:00。
 */

describe('isChristmasDayUTC', () => {
	it('12/25 UTC の開始前（12/24 23:59:59Z）は false', () => {
		expect(isChristmasDayUTC(new Date('2026-12-24T23:59:59Z'))).toBe(false);
	});

	it('12/25 UTC の開始（12/25 00:00:00Z）は true', () => {
		expect(isChristmasDayUTC(new Date('2026-12-25T00:00:00Z'))).toBe(true);
	});

	it('12/25 UTC の終了直前（12/25 23:59:59Z）は true', () => {
		expect(isChristmasDayUTC(new Date('2026-12-25T23:59:59Z'))).toBe(true);
	});

	it('12/26 UTC の開始（12/26 00:00:00Z）は false', () => {
		expect(isChristmasDayUTC(new Date('2026-12-26T00:00:00Z'))).toBe(false);
	});

	it('JST 換算の境界: 12/25 09:00 JST（= 00:00 UTC）は true', () => {
		expect(isChristmasDayUTC(new Date('2026-12-25T09:00:00+09:00'))).toBe(true);
	});

	it('JST 換算の境界: 12/25 08:59 JST（= 12/24 23:59 UTC）は false', () => {
		expect(isChristmasDayUTC(new Date('2026-12-25T08:59:00+09:00'))).toBe(false);
	});

	it('12/25 以外の日（通常日・他の月）は false', () => {
		expect(isChristmasDayUTC(new Date('2026-12-24T12:00:00Z'))).toBe(false);
		expect(isChristmasDayUTC(new Date('2026-11-25T12:00:00Z'))).toBe(false);
		expect(isChristmasDayUTC(new Date('2026-01-01T00:00:00Z'))).toBe(false);
	});
});

describe('christmasRankClass', () => {
	it('クリスマス時は奇数 rank が赤クラス、偶数 rank が緑クラス', () => {
		expect(christmasRankClass(1, true)).toBe('christmas-rank-odd');
		expect(christmasRankClass(2, true)).toBe('christmas-rank-even');
		expect(christmasRankClass(31, true)).toBe('christmas-rank-odd');
		expect(christmasRankClass(30, true)).toBe('christmas-rank-even');
	});

	it('クリスマスでない時は rank があっても何も付けない', () => {
		expect(christmasRankClass(1, false)).toBe('');
		expect(christmasRankClass(2, false)).toBe('');
	});

	it('rank が無い（null / undefined）一覧ではクリスマス時でも何も付けない', () => {
		expect(christmasRankClass(null, true)).toBe('');
		expect(christmasRankClass(undefined, true)).toBe('');
	});
});

describe('クリスマス採用色（#192、本家実測 2026-12-25 13:03 JST、#199）', () => {
	it('定数が採用色と一致する', () => {
		expect(CHRISTMAS_HEADER_BG).toBe('#cc1010');
		expect(CHRISTMAS_RANK_ODD_COLOR).toBe('#be2828');
		expect(CHRISTMAS_RANK_EVEN_COLOR).toBe('#005a00');
	});
});
