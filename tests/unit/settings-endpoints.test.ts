import { describe, it, expect } from 'vitest';
import { GET as localeGET } from '../../src/routes/locale/+server';
import { GET as assistLocaleGET } from '../../src/routes/assist-locale/+server';
import { parseSettings, serializeSettings, SETTINGS_COOKIE, type Settings } from '../../src/lib/settings';

/**
 * /locale と /assist-locale の相互保持（2026-12-05 の言語分離）。
 * 各 endpoint は自分のサブキーだけを更新し、相手のサブキーを保持する。
 * cookies.get は SvelteKit がデコードした後の値（素の JSON）を返す前提で mock する。
 * cookies.set に渡る値も素の JSON（エンコードは SvelteKit の責務で1回だけ）。
 */

type Captured = { name: string; value: string; options: unknown } | null;

function makeEvent(cookieValue: string | undefined, url: string, acceptLanguage?: string) {
	let captured: Captured = null;
	const event = {
		url: new URL(url),
		cookies: {
			get: (name: string) => (name === SETTINGS_COOKIE ? cookieValue : undefined),
			set: (name: string, value: string, options: unknown) => {
				captured = { name, value, options };
			}
		},
		request: new Request(url, {
			headers: acceptLanguage ? { 'accept-language': acceptLanguage } : {}
		})
	};
	return { event, getCaptured: () => captured };
}

async function call(
	handler: (event: never) => unknown,
	cookieValue: string | undefined,
	url: string,
	acceptLanguage?: string
): Promise<{ settings: Settings; location: string }> {
	const { event, getCaptured } = makeEvent(cookieValue, url, acceptLanguage);
	let location = '';
	try {
		await handler(event as never);
		throw new Error('redirect が投げられなかった');
	} catch (e) {
		const r = e as { status?: number; location?: string };
		if (r.status !== 302 || !r.location) throw e;
		location = r.location;
	}
	const captured = getCaptured();
	expect(captured).not.toBeNull();
	expect(captured!.name).toBe(SETTINGS_COOKIE);
	return { settings: parseSettings(captured!.value), location };
}

describe('/assist-locale は assistLang だけを更新し、非デフォルトの ui を保持する', () => {
	it('ui=ja・assist=true の cookie で解説だけ en に切り替える', async () => {
		const before = serializeSettings({ ui: 'ja', assist: true, assistLang: 'ja' });
		const { settings, location } = await call(
			assistLocaleGET as (event: never) => unknown,
			before,
			'http://localhost/assist-locale?lang=en&next=/newest'
		);
		expect(settings).toEqual({ ui: 'ja', assist: true, assistLang: 'en' });
		expect(location).toBe('/newest');
	});

	it('cookie が無ければ既定（ui=en, assist=false）に assistLang だけ入る', async () => {
		const { settings } = await call(
			assistLocaleGET as (event: never) => unknown,
			undefined,
			'http://localhost/assist-locale?lang=ja&next=/',
			'en-US'
		);
		expect(settings).toEqual({ ui: 'en', assist: false, assistLang: 'ja' });
	});
});

describe('/locale は ui だけを更新し、assistLang を保持する', () => {
	it('英語解説を選んだ状態で UI を日本語にしても解説は英語のまま', async () => {
		const before = serializeSettings({ ui: 'en', assist: true, assistLang: 'en' });
		const { settings } = await call(
			localeGET as (event: never) => unknown,
			before,
			'http://localhost/locale?lang=ja&next=/',
			'ja-JP'
		);
		expect(settings).toEqual({ ui: 'ja', assist: true, assistLang: 'en' });
	});

	it('オープンリダイレクト対策（safeNext）は従来どおり効く', async () => {
		const { location } = await call(
			localeGET as (event: never) => unknown,
			undefined,
			'http://localhost/locale?lang=ja&next=//evil.com'
		);
		expect(location).toBe('/');
	});
});
