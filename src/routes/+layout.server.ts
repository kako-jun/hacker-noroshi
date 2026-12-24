import type { LayoutServerLoad } from './$types';
import { resolveSettings, SETTINGS_COOKIE } from '$lib/settings';
import { isChristmasDayUTC } from '$lib/christmas';

export const load: LayoutServerLoad = async ({ locals, cookies, request }) => {
	// 設定は単一の settings cookie に集約（ui / assist / assistLang）。
	// assistLang の既定は Accept-Language から決めるので、cookie が無くても
	// 「UI は英語・解説はブラウザの言語」が初回から成立する。
	// cookie が使えない環境では毎回この既定解決になるだけで、壊れはしない。
	const settings = resolveSettings(
		cookies.get(SETTINGS_COOKIE),
		request.headers.get('accept-language')
	);
	// is_admin も client に渡るが、UI 制御のための公開情報と扱う。秘匿情報を入れないこと。
	return {
		user: locals.user,
		locale: settings.ui,
		// アシストモード（#140）。SSR でこの値からクラスを付け、初期描画のフラッシュを防ぐ。
		assist: settings.assist,
		// 解説（アシスト文）の言語。UI 言語とは独立（2026-12-05）。
		assistLocale: settings.assistLang,
		// 本家 HN のクリスマス仕様（#192）。12/25 UTC の間だけ true。
		// SSR で評価して初期描画から切り替える（クライアント判定のみだとフラッシュする）。
		christmas: isChristmasDayUTC(new Date())
	};
};
