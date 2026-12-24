export const LOCALES = ['en', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
export type StoryType = 'story' | 'ask' | 'show';

/** 値が対応言語かどうか。言語追加は LOCALES への1行追加で済むよう、判定はここに寄せる。 */
export function isLocale(raw: unknown): raw is Locale {
	return typeof raw === 'string' && (LOCALES as readonly string[]).includes(raw);
}

export function normalizeLocale(raw: string | null | undefined): Locale {
	return isLocale(raw) ? raw : 'en';
}

// Stable UI label keys. English and Japanese are display data for the same
// routes/actions; locale must not change behavior.
export const UI_LABELS = {
	en: {
		new: 'new',
		newest: 'newest',
		past: 'past',
		comments: 'comments',
		ask: 'ask',
		show: 'show',
		submit: 'submit',
		login: 'login',
		logout: 'logout',
		'create account': 'create account',
		Guidelines: 'Guidelines',
		FAQ: 'FAQ',
		Lists: 'Lists',
		API: 'API',
		Security: 'Security',
		GitHub: 'GitHub',
		Search: 'Search',
		asknew: 'asknew',
		shownew: 'shownew',
		showhn: 'showhn',
		noobstories: 'noobstories',
		noobcomments: 'noobcomments',
		bestcomments: 'bestcomments',
		best: 'best',
		active: 'active',
		highlights: 'highlights',
		newpoll: 'newpoll',
		polls: 'polls',
		invited: 'invited',
		leaders: 'leaders',
		lists: 'lists',
		from: 'from',
		search: 'search',
		faq: 'faq',
		guidelines: 'guidelines',
		api: 'api',
		admin: 'admin',
		ipban: 'ipban',
		title: 'title',
		url: 'url',
		text: 'text',
		'story-type': 'type',
		'pwa-update-restarting': 'New version available. Restarting...',
		'story-type-story': 'Story',
		'story-type-ask': 'Ask HN',
		'story-type-show': 'Show HN',
		choices: 'choices',
		or: 'or',
		'form-note-submit': 'Leave url blank for a text post.',
		'form-note-poll-prefix': 'Or',
		'form-note-poll-link': 'submit a poll',
		'form-note-poll':
			'Choices: one per line, blank lines OK between. Minimum 2, maximum 10. Each choice up to 300 characters.',
		Login: 'Login',
		'Create Account': 'Create Account',
		username: 'username',
		password: 'password',
		'login-note':
			'Usernames can only contain letters, digits, underscores, and hyphens, and should be between 3 and 15 characters long. Passwords should be at least 8 characters.',
		lang: '日本語',
		hide: 'hide',
		'un-hide': 'un-hide',
		flag: 'flag',
		'un-flag': 'un-flag',
		discuss: 'discuss',
		comment: 'comment',
		commentsLabel: 'comments',
		point: 'point',
		points: 'points',
		by: 'by',
		edit: 'edit',
		delete: 'delete',
		vouch: 'vouch',
		pool: 'pool',
		'un-pool': 'unpool',
		invite: 'invite',
		favorite: 'favorite',
		'un-fav': 'un-fav',
		parent: 'parent',
		root: 'root',
		context: 'context',
		next: 'next',
		prev: 'prev',
		reply: 'reply',
		More: 'More',
		cancel: 'cancel',
		update: 'update',
		'add comment': 'add comment'
	},
	ja: {
		new: '新着',
		newest: '新着',
		past: '過去',
		comments: 'コメント',
		ask: '質問',
		show: '作ったもの',
		submit: '投稿',
		login: 'ログイン',
		logout: 'ログアウト',
		'create account': 'アカウント作成',
		Guidelines: 'ガイドライン',
		FAQ: 'FAQ',
		Lists: '一覧',
		API: 'API',
		Security: 'Security',
		GitHub: 'GitHub',
		Search: '検索',
		asknew: '新着の質問',
		shownew: '新着の作ったもの',
		showhn: '作ったもの',
		noobstories: '新規ユーザーの投稿',
		noobcomments: '新規ユーザーのコメント',
		bestcomments: 'ベストコメント',
		best: 'ベスト',
		active: 'アクティブ',
		highlights: 'ハイライト',
		newpoll: '新規投票',
		polls: '投票',
		invited: '招待',
		leaders: 'ランキング',
		lists: '一覧',
		from: 'ドメイン',
		search: '検索',
		faq: 'FAQ',
		guidelines: 'ガイドライン',
		api: 'API',
		admin: '管理',
		ipban: 'IP BAN',
		title: 'タイトル',
		url: 'URL',
		text: '本文',
		'story-type': '種別',
		'pwa-update-restarting': '新しいバージョンがあります。再起動します...',
		'story-type-story': '通常投稿',
		'story-type-ask': '質問',
		'story-type-show': '作ったもの',
		choices: '選択肢',
		or: 'または',
		'form-note-submit': 'URLを空にするとテキスト投稿になります。',
		'form-note-poll-prefix': 'または',
		'form-note-poll-link': '投票を投稿',
		'form-note-poll':
			'選択肢は1行に1つずつ入力してください。空行は無視されます。2個以上10個以下、各選択肢は300文字までです。',
		Login: 'ログイン',
		'Create Account': 'アカウント作成',
		username: 'ユーザー名',
		password: 'パスワード',
		'login-note':
			'ユーザー名に使えるのは英数字、アンダースコア、ハイフンのみです。長さは3〜15文字、パスワードは8文字以上にしてください。',
		lang: 'English',
		hide: '非表示',
		'un-hide': '非表示解除',
		flag: '通報',
		'un-flag': '通報解除',
		discuss: '議論する',
		comment: 'コメント',
		commentsLabel: 'コメント',
		point: '点',
		points: '点',
		by: '投稿者',
		edit: '編集',
		delete: '削除',
		vouch: '復活',
		pool: 'プール',
		'un-pool': 'プール解除',
		invite: '招待',
		favorite: 'お気に入り',
		'un-fav': 'お気に入り解除',
		parent: '親',
		root: '先頭',
		context: '文脈',
		next: '次',
		prev: '前',
		reply: '返信',
		More: '次へ',
		cancel: 'キャンセル',
		update: '更新',
		'add comment': 'コメントを追加'
	}
} as const;

export const STORY_TYPE_OPTIONS = [
	{ id: 'story', labelKey: 'story-type-story' },
	{ id: 'ask', labelKey: 'story-type-ask' },
	{ id: 'show', labelKey: 'story-type-show' }
] as const satisfies readonly { id: StoryType; labelKey: string }[];

export function normalizeStoryType(raw: FormDataEntryValue | string | null | undefined): StoryType {
	return raw === 'ask' || raw === 'show' ? raw : 'story';
}

export function storyTypeFromTitle(title: string): StoryType | null {
	const normalized = title.trim().toLowerCase();
	if (normalized.startsWith('ask hn:')) return 'ask';
	if (normalized.startsWith('show hn:')) return 'show';
	return null;
}

export function storyTypeFromTitleOrInput(
	title: string,
	rawType: FormDataEntryValue | string | null | undefined
): StoryType {
	return storyTypeFromTitle(title) ?? normalizeStoryType(rawType);
}

export function storyTypeLabel(type: string | null | undefined, locale: Locale): string {
	if (type !== 'ask' && type !== 'show') return '';
	return label(`story-type-${type}`, locale);
}

export function hasLegacyStoryTypePrefix(title: string, type: string | null | undefined): boolean {
	const detected = storyTypeFromTitle(title);
	return detected !== null && detected === type;
}

export function label(key: string, locale: Locale): string {
	const labels = UI_LABELS[locale] as Record<string, string>;
	return labels[key] ?? key;
}

export function alternateLocale(locale: Locale): Locale {
	return locale === 'ja' ? 'en' : 'ja';
}

export function localeToggleHref(locale: Locale, pathname: string, search = ''): string {
	const next = `${pathname}${search}`;
	return `/locale?lang=${alternateLocale(locale)}&next=${encodeURIComponent(next)}`;
}

/**
 * 言語の表示名（その言語自身の名前）。言語セレクタは対応言語を全部並べるので、
 * 名前はここを正本にする（言語が増えたら LOCALES とここに1行足すだけ）。
 */
export const LOCALE_NAMES: Record<Locale, string> = {
	en: 'English',
	ja: '日本語'
};

export function localeName(locale: Locale): string {
	return LOCALE_NAMES[locale];
}

/** 解説言語（右下ドック）を指定の言語に切り替えるリンク。UI 言語の切替とは独立（2026-12-05）。 */
export function assistLocaleHref(target: Locale, pathname: string, search = ''): string {
	const next = `${pathname}${search}`;
	return `/assist-locale?lang=${target}&next=${encodeURIComponent(next)}`;
}

// English UI label -> Japanese tooltip. Kept for English mode and for places
// that still intentionally render HN-compatible English labels.
export const TOOLTIP_JA = {
	// ヘッダー nav
	new: '新着',
	newest: '新着',
	past: '過去',
	comments: 'コメント',
	ask: 'Ask HN（質問・相談）',
	show: 'Show HN（自作紹介）',
	submit: '投稿',

	// ヘッダー右 / 認証
	login: 'ログイン',
	logout: 'ログアウト',
	'create account': 'アカウント作成',

	// フッター
	Guidelines: 'ガイドライン',
	FAQ: 'よくある質問',
	Lists: '各種一覧',
	API: '公開 API のドキュメント',
	Security: 'セキュリティ・脆弱性の報告先',
	GitHub: 'GitHub リポジトリ',
	Search: '検索',

	// topright (ページ名)
	asknew: '新着の Ask HN',
	shownew: '新着の Show HN',
	showhn: 'Show HN',
	noobstories: '新規ユーザーの投稿',
	noobcomments: '新規ユーザーのコメント',
	bestcomments: 'ベストコメント',
	best: 'ベスト（高得点）',
	active: 'アクティブ（議論中）',
	highlights: 'ハイライト',
	newpoll: '新規投票（poll）作成',
	polls: '投票（poll）一覧',
	invited: '再投稿へ招待されたストーリー',
	leaders: '高 karma ユーザー',
	lists: '各種一覧',
	from: 'ドメイン別投稿',
	search: '検索',
	faq: 'よくある質問',
	guidelines: 'ガイドライン',
	api: '公開 API のドキュメント',
	admin: '管理者画面',
	ipban: 'IP BAN 管理',

	// アクションリンク
	edit: '編集',
	delete: '削除',
	hide: '非表示にする',
	'un-hide': '非表示を解除',
	flag: '通報する',
	'un-flag': '通報を取り消す',
	vouch: '復活させる（dead 解除）',
	// pool は topright（ページ名）とアクションリンクでキーを共用するため、
	// どちらの title にも使える中立形にする（#197 レビュー S1）
	pool: 'フロントページ再掲候補（pool）',
	'un-pool': 'pool から外す',
	invite: '再投稿へ招待する（invited）',
	favorite: 'お気に入りに追加',
	'un-fav': 'お気に入り解除',
	parent: '親コメントへ',
	root: 'スレッドの先頭へ',
	context: '前後の文脈を見る',
	next: '次へ',
	// prev はコメントツリー行で next と対に描画する（#157）。本家 HN も
	// item ページのコメント行に prev | next を出す（DFS 順の前後コメントへ）。
	prev: '前へ',
	reply: '返信',
	More: '次のページ',
	cancel: 'キャンセル',
	update: '更新',
	'add comment': 'コメントを追加'
} as const;

export function tooltipJa(key: string): string {
	return (TOOLTIP_JA as Record<string, string>)[key] ?? '';
}

export function tooltip(key: string, locale: Locale): string {
	if (locale === 'en') return tooltipJa(key);
	return label(key, 'en');
}
