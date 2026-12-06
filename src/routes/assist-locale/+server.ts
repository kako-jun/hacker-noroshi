import type { RequestHandler } from './$types';
import { normalizeLocale } from '$lib/i18n';
import { safeNext } from '$lib/safe-next';
import {
	resolveSettings,
	serializeSettings,
	SETTINGS_COOKIE,
	SETTINGS_COOKIE_OPTIONS
} from '$lib/settings';
import { redirect } from '@sveltejs/kit';

export const GET: RequestHandler = ({ url, cookies, request }) => {
	const assistLang = normalizeLocale(url.searchParams.get('lang'));
	const next = safeNext(url.searchParams.get('next'));

	// settings cookie の assistLang サブキーだけを更新し、ui / assist は保持する
	// （解説言語の切替がサイトの表示言語に影響しないのが分離の要点）。
	const settings = resolveSettings(
		cookies.get(SETTINGS_COOKIE),
		request.headers.get('accept-language')
	);
	cookies.set(SETTINGS_COOKIE, serializeSettings({ ...settings, assistLang }), {
		...SETTINGS_COOKIE_OPTIONS
	});

	throw redirect(302, next);
};
