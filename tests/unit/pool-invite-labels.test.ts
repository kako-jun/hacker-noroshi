/**
 * Unit tests for pool / invited の文言 (Issue #194).
 *
 * assist.test.ts には UI_LABELS の ja/en キー対称ガードと assistIntro の
 * 全ルート網羅ガードが既にある。ここでは #194 で新規追加されたキー・文言が
 * ja/en 両方に存在し、期待値どおりであることを明示的に固定する。
 */
import { describe, it, expect } from 'vitest';
import { assistHint, assistIntro } from '../../src/lib/assist';
import { LOCALES, UI_LABELS, label, tooltip, tooltipJa } from '../../src/lib/i18n';

describe('UI_LABELS の pool / invite キー (#194)', () => {
	it('V1: en に pool / un-pool / invite がある', () => {
		expect(UI_LABELS.en.pool).toBe('pool');
		expect(UI_LABELS.en['un-pool']).toBe('unpool');
		expect(UI_LABELS.en.invite).toBe('invite');
	});

	it('V2: ja に pool / un-pool / invite がある', () => {
		expect(UI_LABELS.ja.pool).toBe('プール');
		expect(UI_LABELS.ja['un-pool']).toBe('プール解除');
		expect(UI_LABELS.ja.invite).toBe('招待');
	});

	it('V3: 全ロケールで3キーが非空', () => {
		for (const locale of LOCALES) {
			for (const key of ['pool', 'un-pool', 'invite'] as const) {
				expect(UI_LABELS[locale][key], `${locale}:${key}`).not.toBe('');
			}
		}
	});

	it('V4: TOOLTIP_JA に pool / un-pool / invite がある', () => {
		expect(tooltipJa('pool')).not.toBe('');
		expect(tooltipJa('un-pool')).not.toBe('');
		expect(tooltipJa('invite')).not.toBe('');
	});
});

describe('topright（ヘッダーページ名）用ラベル (#197)', () => {
	it('V7: label(invited) が en="invited" / ja="招待"', () => {
		expect(label('invited', 'en')).toBe('invited');
		expect(label('invited', 'ja')).toBe('招待');
	});

	it('V8: label(pool) が en="pool" / ja="プール"（既存エントリの流用）', () => {
		expect(label('pool', 'en')).toBe('pool');
		expect(label('pool', 'ja')).toBe('プール');
	});

	it('V9: TOOLTIP_JA に invited（ページ名説明）がある', () => {
		expect(tooltipJa('invited')).toBe('再投稿へ招待されたストーリー');
	});

	it('V10: レイアウトが使う tooltip(key, locale) 経由でも両ロケールで引ける', () => {
		// en UI の title は TOOLTIP_JA、ja UI の title は英語ラベル（既存仕様）
		expect(tooltip('invited', 'en')).toBe('再投稿へ招待されたストーリー');
		expect(tooltip('invited', 'ja')).toBe('invited');
		expect(tooltip('pool', 'ja')).toBe('pool');
	});

	it('V11: pool の tooltip は topright とアクションで共用できる中立形（レビュー S1）', () => {
		expect(tooltip('pool', 'en')).toBe('フロントページ再掲候補（pool）');
		expect(tooltipJa('pool')).toBe('フロントページ再掲候補（pool）');
	});
});

describe('assist の pool / invite 文言 (#194)', () => {
	it('V5: assistHint の item.pool / item.unpool / item.invite が ja/en 両方にある', () => {
		for (const key of ['item.pool', 'item.unpool', 'item.invite']) {
			for (const locale of LOCALES) {
				expect(assistHint(key, locale), `${locale}:${key}`).not.toBe('');
			}
		}
	});

	it('V6: assistIntro の /pool / /invited が ja/en 両方にある', () => {
		for (const route of ['/pool', '/invited']) {
			for (const locale of LOCALES) {
				expect(assistIntro(route, locale), `${locale}:${route}`).not.toBe('');
			}
		}
	});
});
