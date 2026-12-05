import { describe, it, expect } from 'vitest';
import {
	detectAssistLang,
	parseSettings,
	parseSettingsCookieHeader,
	resolveSettings,
	serializeSettings,
	SETTINGS_COOKIE,
	type Settings
} from '../../src/lib/settings';
import { assistLangToggleLabel, assistLangToggleTitle } from '../../src/lib/assist';

/**
 * 設定の単一保存形式（settings cookie）と、UI 言語／解説言語の分離（2026-12-05）。
 * - トップレベルキーは `noroshi-settings` 1つだけ、内側に { ui, assist, assistLang }。
 * - 既定: ui='en'（本家 HN の練習）、assist=false、assistLang はブラウザ言語から。
 * - 後方互換なし: 旧 locale/assist cookie は読まない（resolveSettings は settings
 *   cookie と Accept-Language しか見ない）。
 * - cookie が壊れている/使えない環境では既定値に落ちて壊れない。
 */

describe('SETTINGS_COOKIE', () => {
	it('トップレベルキーは noroshi-settings の1つ', () => {
		expect(SETTINGS_COOKIE).toBe('noroshi-settings');
	});
});

describe('detectAssistLang', () => {
	it('日本語ブラウザは ja', () => {
		expect(detectAssistLang('ja-JP,ja;q=0.9,en;q=0.8')).toBe('ja');
		expect(detectAssistLang('ja')).toBe('ja');
	});

	it('英語ブラウザは en', () => {
		expect(detectAssistLang('en-US,en;q=0.9')).toBe('en');
	});

	it('提示順で最初の対応言語を採る（非対応が先でも読み飛ばす）', () => {
		expect(detectAssistLang('fr-FR,fr;q=0.9,ja;q=0.8')).toBe('ja');
		expect(detectAssistLang('de-DE,en;q=0.5')).toBe('en');
	});

	it('対応言語が無い・ヘッダ自体が無い場合は en に落ちる', () => {
		expect(detectAssistLang('fr-FR,fr;q=0.9')).toBe('en');
		expect(detectAssistLang(null)).toBe('en');
		expect(detectAssistLang(undefined)).toBe('en');
		expect(detectAssistLang('')).toBe('en');
	});
});

describe('parseSettings / serializeSettings', () => {
	it('往復で値が保たれる', () => {
		const s: Settings = { ui: 'ja', assist: true, assistLang: 'en' };
		expect(parseSettings(serializeSettings(s))).toEqual(s);
	});

	it('cookie 値が無い場合は既定（ui=en, assist=false, assistLang はフォールバック）', () => {
		expect(parseSettings(null)).toEqual({ ui: 'en', assist: false, assistLang: 'en' });
		expect(parseSettings(undefined, 'ja')).toEqual({ ui: 'en', assist: false, assistLang: 'ja' });
		expect(parseSettings('')).toEqual({ ui: 'en', assist: false, assistLang: 'en' });
	});

	it('壊れた値（JSON でない・オブジェクトでない）は既定に落ちて例外を出さない', () => {
		expect(parseSettings('not-json')).toEqual({ ui: 'en', assist: false, assistLang: 'en' });
		expect(parseSettings('"just a string"')).toEqual({
			ui: 'en',
			assist: false,
			assistLang: 'en'
		});
		expect(parseSettings('%E0%A4%A')).toEqual({ ui: 'en', assist: false, assistLang: 'en' });
	});

	it('フィールド毎に検証し、壊れたフィールドだけ既定に落とす', () => {
		const raw = JSON.stringify({ ui: 'xx', assist: true, assistLang: 'ja', extra: 'ignored' });
		expect(parseSettings(raw)).toEqual({ ui: 'en', assist: true, assistLang: 'ja' });
	});

	it('assist は厳密に true のときだけオン（文字列 "1" 等は旧形式なので採らない）', () => {
		const raw = JSON.stringify({ ui: 'en', assist: '1', assistLang: 'en' });
		expect(parseSettings(raw).assist).toBe(false);
	});
});

describe('resolveSettings', () => {
	it('cookie が無ければ Accept-Language から assistLang の既定を決め、ui は英語', () => {
		expect(resolveSettings(null, 'ja-JP,ja;q=0.9')).toEqual({
			ui: 'en',
			assist: false,
			assistLang: 'ja'
		});
		expect(resolveSettings(null, 'en-US')).toEqual({ ui: 'en', assist: false, assistLang: 'en' });
	});

	it('cookie の assistLang が Accept-Language より優先される（独立に永続化される）', () => {
		const raw = serializeSettings({ ui: 'en', assist: true, assistLang: 'en' });
		// 日本語ブラウザでも、明示的に英語解説を選んでいれば英語のまま。
		expect(resolveSettings(raw, 'ja-JP')).toEqual({ ui: 'en', assist: true, assistLang: 'en' });
	});

	it('ui と assistLang は互いに影響しない（片方だけ違う設定がそのまま解決される）', () => {
		const raw = serializeSettings({ ui: 'ja', assist: false, assistLang: 'en' });
		expect(resolveSettings(raw, 'ja-JP')).toEqual({ ui: 'ja', assist: false, assistLang: 'en' });
	});
});

describe('parseSettingsCookieHeader（クライアントの読み直し）', () => {
	const fallback: Settings = { ui: 'en', assist: false, assistLang: 'ja' };

	it('document.cookie 形式の文字列から settings を1回デコードして取り出す', () => {
		const value = encodeURIComponent(
			serializeSettings({ ui: 'ja', assist: true, assistLang: 'en' })
		);
		const header = `session=abc; ${SETTINGS_COOKIE}=${value}; other=1`;
		expect(parseSettingsCookieHeader(header, fallback)).toEqual({
			ui: 'ja',
			assist: true,
			assistLang: 'en'
		});
	});

	it('settings cookie が無ければ fallback をそのまま返す（別タブ巻き戻し防止の土台）', () => {
		expect(parseSettingsCookieHeader('session=abc', fallback)).toEqual(fallback);
		expect(parseSettingsCookieHeader('', fallback)).toEqual(fallback);
		expect(parseSettingsCookieHeader(null, fallback)).toEqual(fallback);
	});

	it('値が壊れていれば fallback に落ちる', () => {
		expect(parseSettingsCookieHeader(`${SETTINGS_COOKIE}=%E0%A4%A`, fallback)).toEqual(fallback);
		// デコードは通るが JSON として壊れている場合も、parseSettings の既定ではなく
		// fallback 全体に倒す（契約の対称性）。
		expect(parseSettingsCookieHeader(`${SETTINGS_COOKIE}=not-json`, fallback)).toEqual(fallback);
	});
});

describe('assistLangToggleLabel / assistLangToggleTitle', () => {
	it('ラベルは切替先の言語名で読ませる', () => {
		expect(assistLangToggleLabel('ja')).toBe('解説: English');
		expect(assistLangToggleLabel('en')).toBe('Help: 日本語');
	});

	it('説明は現在の解説言語で書かれ、サイト言語が変わらない旨を含む', () => {
		expect(assistLangToggleTitle('ja')).toContain('英語に切り替える');
		expect(assistLangToggleTitle('en')).toContain('Japanese');
	});
});
