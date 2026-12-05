// ユーザー設定の単一の保存形式（2026-12-05、kako の決定）。
//
// 設定はトップレベルで1つの cookie（`noroshi-settings`）に集約し、その内側に
// サブキー { ui, assist, assistLang } を URL エンコードした JSON で持つ。
// 以前の `locale` / `assist` の2 cookie 方式からの移行はしない（後方互換は不要と
// kako が明言）。旧 cookie は読まないので、残っていても無視される。
//
// - ui: サイト本体（右上リンクで切り替える表示言語）。既定は英語
//   （本家 Hacker News の練習場なので、UI は英語のままが望ましい）。
// - assist: アシストモードの ON/OFF。既定はオフ。
// - assistLang: 右下ドックの解説（アシスト文）の言語。ui とは独立。
//   既定はブラウザの言語（Accept-Language）から決める — 日本語ブラウザなら
//   「本文は英語、解説は日本語」が最初から成立する。英語しか読めない人の
//   ために英語解説も選べる。
//
// 保存先が cookie なのは SSR で初期描画フラッシュを防ぐため（DESIGN.md の
// 不変条件）。cookie が使えないブラウザ環境では書き込みが単に効かず、
// 読み取りは既定値に落ちるだけで壊れない（その回かぎりの表示になる）。

import type { Locale } from './i18n';

export const SETTINGS_COOKIE = 'noroshi-settings';

export interface Settings {
	ui: Locale;
	assist: boolean;
	assistLang: Locale;
}

/** cookie の保存属性。旧 locale cookie と同じ（クライアントからも書くので httpOnly は付けない）。 */
export const SETTINGS_COOKIE_OPTIONS = {
	path: '/',
	httpOnly: false,
	sameSite: 'lax',
	secure: false,
	maxAge: 365 * 24 * 60 * 60
} as const;

/**
 * Accept-Language から解説言語の既定を決める。
 * 提示順（＝ブラウザの優先順）に走査し、最初に対応言語（ja/en）へ寄せられる
 * タグを採用する。`ja-JP` のような地域サブタグは基底言語で判定する。
 * q 値は見ない（仕様は「最初の対応言語」）。通常のブラウザは提示順自体が
 * q 降順なので実害は無いが、順序と重みが食い違うヘッダでは順序が勝つ。
 * 対応言語が無ければ英語（HN の言語であり、英語解説が最も広く読める）。
 */
export function detectAssistLang(acceptLanguage: string | null | undefined): Locale {
	if (!acceptLanguage) return 'en';
	for (const part of acceptLanguage.split(',')) {
		const tag = part.split(';')[0].trim().toLowerCase();
		if (!tag) continue;
		const base = tag.split('-')[0];
		if (base === 'ja') return 'ja';
		if (base === 'en') return 'en';
	}
	return 'en';
}

/**
 * settings cookie の値（デコード済みの素の JSON 文字列）を検証して Settings に
 * する。フィールド毎に検証し、壊れたフィールドだけ既定値に落とす（全体を
 * 捨てない）。fallbackAssistLang は cookie に assistLang が無い/壊れている
 * ときの既定（通常は detectAssistLang の結果）。値が丸ごと壊れていれば
 * 全フィールド既定。
 */
export function parseSettings(
	raw: string | null | undefined,
	fallbackAssistLang: Locale = 'en'
): Settings {
	const fallback: Settings = { ui: 'en', assist: false, assistLang: fallbackAssistLang };
	if (!raw) return fallback;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return fallback;
	}
	if (!parsed || typeof parsed !== 'object') return fallback;
	const obj = parsed as Record<string, unknown>;
	return {
		ui: obj.ui === 'ja' || obj.ui === 'en' ? obj.ui : fallback.ui,
		assist: obj.assist === true,
		assistLang:
			obj.assistLang === 'ja' || obj.assistLang === 'en' ? obj.assistLang : fallback.assistLang
	};
}

/**
 * Settings を cookie 値の素の JSON 文字列に直す。キーの順序は固定。
 * URL エンコードはここでは行わない — 書き手がちょうど1回だけ行う
 * （サーバは SvelteKit の cookies.set の既定エンコード、クライアントは
 * writeSettingsCookie の代入時）。二重エンコードになると読み手ごとに
 * デコード回数が食い違い形式が分裂するため、ここを単一の責務に寄せる。
 */
export function serializeSettings(settings: Settings): string {
	return JSON.stringify({ ui: settings.ui, assist: settings.assist, assistLang: settings.assistLang });
}

/**
 * リクエストから実効設定を解決する。優先順位は「settings cookie ＞ 既定」のみ
 * （後方互換なし）。assistLang の既定だけは Accept-Language から決める。
 */
export function resolveSettings(
	rawCookie: string | null | undefined,
	acceptLanguage: string | null | undefined
): Settings {
	return parseSettings(rawCookie, detectAssistLang(acceptLanguage));
}

/**
 * `document.cookie` 形式の文字列（"a=1; noroshi-settings=%7B...; b=2"）から
 * settings を取り出す。値は URL エンコード済みなので1回デコードしてから
 * parseSettings に渡す。cookie 自体が無い/壊れている場合は fallback を返す。
 * クライアントが「今の cookie」を読み直すための純関数（テスト対象）。
 */
export function parseSettingsCookieHeader(
	cookieHeader: string | null | undefined,
	fallback: Settings
): Settings {
	if (!cookieHeader) return fallback;
	for (const part of cookieHeader.split(';')) {
		const eq = part.indexOf('=');
		if (eq < 0) continue;
		if (part.slice(0, eq).trim() !== SETTINGS_COOKIE) continue;
		const raw = part.slice(eq + 1).trim();
		try {
			const decoded = decodeURIComponent(raw);
			// 値が「あるが壊れている」場合は parseSettings の既定ではなく fallback
			// 全体に倒す（デコード失敗時と契約を揃える）。parseSettings 自体は
			// フィールド単位の部分破損を拾うので、ここでは丸ごと非JSONのときだけ弾く。
			const parsed: unknown = JSON.parse(decoded);
			if (!parsed || typeof parsed !== 'object') return fallback;
			return parseSettings(decoded, fallback.assistLang);
		} catch {
			return fallback;
		}
	}
	return fallback;
}

/**
 * クライアントの現在時点の実効設定を読む。ページ読込時の data は別タブで
 * 変わった cookie を映さないため、書き戻しの前にここで読み直してマージする
 * （古いタブのアシストトグルが新しい ui / assistLang を巻き戻さないため）。
 */
export function readClientSettings(fallback: Settings): Settings {
	try {
		return parseSettingsCookieHeader(document.cookie, fallback);
	} catch {
		return fallback;
	}
}

/**
 * クライアント側で settings cookie を書き換える（アシストスイッチの即時トグル用）。
 * URL エンコードはここで1回だけ行う（serializeSettings は素の JSON を返す）。
 * cookie が禁止されている環境では代入が単に無効になるだけで例外は出ないが、
 * 念のため握りつぶし、表示側のトグル自体は成立させる。
 */
export function writeSettingsCookie(settings: Settings): void {
	try {
		document.cookie = `${SETTINGS_COOKIE}=${encodeURIComponent(serializeSettings(settings))}; path=/; max-age=${SETTINGS_COOKIE_OPTIONS.maxAge}; samesite=lax`;
	} catch {
		// cookie 不可の環境では保存を諦める（その場の表示切替は呼び出し側の state で成立）。
	}
}
