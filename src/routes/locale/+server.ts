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
	const locale = normalizeLocale(url.searchParams.get('lang'));
	const next = safeNext(url.searchParams.get('next'));

	// settings cookie の ui サブキーだけを更新し、assist / assistLang は保持する
	// （右上の切替で解説言語まで連動して変わるのが旧仕様の問題だった）。
	const settings = resolveSettings(
		cookies.get(SETTINGS_COOKIE),
		request.headers.get('accept-language')
	);
	cookies.set(SETTINGS_COOKIE, serializeSettings({ ...settings, ui: locale }), {
		...SETTINGS_COOKIE_OPTIONS
	});

	throw redirect(302, next);
};
