// アシストモード（#140）の「定義データ」。
//
// アシストは Hacker Noroshi 独自の操作補助層。オンの間だけ、各画面の上部にその画面が何かの解説を出し、
// 主要コントロールの近くに「押すとどうなるか」「何を書くのが定番か」を出す。オフなら HN 忠実な素の画面に戻る。
// 表示は CSS（`.assist-on` 配下でだけ可視）で切り替え、内容はここに ja/en で集約する（i18n.ts と同じ流儀）。
//
// HN 橙は使わず青系のアシスト色で、HN コア UI と視覚的に分離する（描画は app.css の .assist-* ）。

import { localeName, type Locale } from './i18n';

/**
 * 解説言語セレクタのグループラベル（aria-label）。セレクタは対応言語の名前を
 * 全部並べ、現在の言語はリンクでなく太字で示す（ヘッダ nav の現在ページ表示と
 * 同じ流儀）。単独トグルは「今の言語か切替先か」が紛らわしいため廃止した
 * （2026-12-06、kako の指摘）。言語名そのものは i18n.ts の LOCALE_NAMES が正本。
 */
const ASSIST_LANG_SELECTOR_LABEL: Record<Locale, string> = {
	ja: '解説の言語',
	en: 'Guide language'
};

export function assistLangSelectorLabel(assistLocale: Locale): string {
	return ASSIST_LANG_SELECTOR_LABEL[assistLocale];
}

/** 解説言語セレクタで「他の言語」リンクに付ける説明（ツールチップ）。現在の解説言語で書く。 */
const ASSIST_LANG_OPTION_TITLE: Record<Locale, (targetName: string) => string> = {
	ja: (targetName) =>
		`解説の言語を「${targetName}」に切り替える（サイトの表示言語は変わりません）`,
	en: (targetName) => `Switch the guide language to ${targetName} (the site language stays as is)`
};

export function assistLangOptionTitle(target: Locale, assistLocale: Locale): string {
	return ASSIST_LANG_OPTION_TITLE[assistLocale](localeName(target));
}

/** 画面ごとの「この画面は何か」解説。キーは SvelteKit の route id（`page.route.id`）。
 *  描画は +layout.svelte が現在の route id でここを 1 箇所だけ引く（個別ページにベタ書きしない）。 */
const ASSIST_INTRO: Record<Locale, Record<string, string>> = {
	ja: {
		// 日本語ラベルを先に出し、本家 Hacker News（英語）の用語を括弧で教える: 見ている語と一致しつつ、
		// いずれ英語の本家でデビューするための練習になる（#140）。
		// 頭の intro は「この画面は◯◯（HN語）」程度の短い1〜2文に留め、詳細は対象 UI 脇のヒントに任せる（#170）。
		'/': 'ここは「ハッカーのろし」。本家 Hacker News（英語）でデビューするための練習場です。新着（new）・質問（Ask）・作ったもの（Show）を眺めてみましょう。',
		'/submit': '投稿ページです。タイトルと、リンク（URL）か本文（text）のどちらかを入れて送信します。',
		'/ask': '質問（本家 Hacker News では「Ask」）：コミュニティへの質問・相談が集まる場所です。',
		'/show': '作ったもの（本家 Hacker News では「Show」）：自作のツールやサービスを見せる場所です。',
		'/showhn': '作ったもの（本家 Hacker News では「Show HN」）：自作物の投稿だけを集めた一覧です。',
		'/newest': '新着（本家 Hacker News では「new」）：投稿されたばかりのストーリーが新しい順に並びます。',
		'/asknew': '新着の質問（本家 Hacker News では「Ask」の新着）：質問のうち、投稿されたばかりのものが並びます。',
		'/shownew': '新着の作ったもの（本家 Hacker News では「Show」の新着）：自作物のうち、投稿されたばかりのものが並びます。',
		'/front': '過去（本家 Hacker News では「past」）：指定した日付に上位だったストーリーを振り返れます。日付はページ上部のリンクで前後に動かせます。',
		'/best': 'ベスト（本家 Hacker News では「best」）：直近で特に高得点だったストーリーが並びます。',
		'/active': 'アクティブ（本家 Hacker News では「active」）：いま議論が活発な（コメントの多い）ストーリーが並びます。',
		'/newcomments': '新着コメント（本家 Hacker News では「comments」）：サイト全体の最新コメントが新しい順に流れます。',
		'/bestcomments': 'ベストコメント（本家 Hacker News では「bestcomments」）：高く評価されたコメントが並びます。',
		'/noobstories': '新規ユーザーの投稿（本家 Hacker News では「noobstories」）：登録まもないユーザーのストーリーが並びます。',
		'/noobcomments': '新規ユーザーのコメント（本家 Hacker News では「noobcomments」）：登録まもないユーザーのコメントが並びます。',
		'/highlights': 'ハイライト（本家 Hacker News では「highlights」）：特に注目されたコメントを集めたページです。',
		'/polls': '投票（本家 Hacker News では「polls」）：アンケート（poll）の一覧です。',
		'/pool': 'プール（本家 Hacker News では「pool」）：フロントページ再掲の候補として選ばれたストーリーが並びます。',
		'/invited': '招待（本家 Hacker News では「invited」）：見過ごされて再投稿へ招待されたストーリーが並びます。',
		'/newpoll': 'アンケート（本家 Hacker News では「poll」）を作るページです。質問のタイトルと選択肢を入力して送信します。',
		'/leaders': 'ランキング（本家 Hacker News では「leaders」）：カルマ（karma）の高いユーザーが並びます。',
		'/lists': '一覧（本家 Hacker News では「lists」）：さまざまな切り口の一覧ページへのリンク集です。',
		'/from': 'ドメイン別（本家 Hacker News では「from」）：特定のドメインからの投稿だけを集めたページです。',
		'/item/[id]': 'ストーリー（投稿）の詳細ページです。本文・投票・コメント（comments）がここに集まります。',
		'/comment/[id]': 'コメントの個別ページです。このコメント1件を単独で表示しています。文脈（context）や親（parent）から前後をたどれます。',
		'/login': 'ログインと新規登録のページです。投稿・投票・コメントにはアカウントが必要です。',
		'/signup': '新規登録のページです。ユーザー名（username）とパスワード（password）を決めてアカウントを作成します。',
		'/user/[id]': 'ユーザーのプロフィールページです。カルマ（karma）や自己紹介、その人の活動をたどれます。',
		'/user/[id]/submissions': 'このユーザーの投稿（submissions）一覧です。',
		'/user/[id]/comments': 'このユーザーのコメント（comments）一覧です。',
		'/user/[id]/favorites': 'このユーザーのお気に入り（favorites）一覧です。',
		'/user/[id]/hidden': 'あなたが非表示（hidden）にしたストーリーの一覧です。自分だけが見られます。',
		'/search': '検索ページです。ストーリー（投稿）とコメントをキーワードで横断して探せます。種別メニューで All／Stories／Comments に絞り込めます。',
		'/faq': 'FAQ（よくある質問）：ハッカーのろしと本家 Hacker News の使い方をまとめたページです。',
		'/guidelines': 'ガイドライン（本家 Hacker News では「guidelines」）：投稿・コメントの心得をまとめたページです。',
		'/api-docs': 'API：外部のプログラムから投稿やコメントを取得するための、公開 API の解説ページです。',
		'/noprocrast': 'noprocrast（やりすぎ防止）：一定時間で利用を区切る、本家 Hacker News 由来の設定の説明ページです。',
		'/admin/ipban': '管理者用：IP BAN（アクセス禁止）を管理するページです。',
		'/ipban': 'あなたの IP がアクセス禁止（IP BAN）になっていないか確認するページです。されていれば、その場で解除を申請できます。'
	},
	en: {
		'/': 'This is Hacker Noroshi — a practice ground for debuting on the real (English) Hacker News. Browse new / ask / show.',
		'/submit': 'The submit page. Enter a title and either a URL or text, then submit.',
		'/ask': 'Ask — questions and discussion for the community.',
		'/show': 'Show — a place to show tools and services you built.',
		'/showhn': 'Show HN — the list of things people built.',
		'/newest': 'New — stories listed newest first.',
		'/asknew': 'Ask (new) — the newest Ask posts, latest first.',
		'/shownew': 'Show (new) — the newest Show posts, latest first.',
		'/front': 'Front page archive — which stories were on top for a given date. Step the date with the links at the top of the page.',
		'/best': 'Best — the highest-scoring stories from recently.',
		'/active': 'Active — stories with the most active discussion right now.',
		'/newcomments': 'New Comments — the latest comments across the whole site.',
		'/bestcomments': 'Best Comments — the most highly-rated comments.',
		'/noobstories': 'Noob Stories — stories from newly-registered users.',
		'/noobcomments': 'Noob Comments — comments from newly-registered users.',
		'/highlights': 'Highlights — a collection of notable comments.',
		'/polls': 'Polls — the list of polls.',
		'/pool': 'Pool — stories selected for a second chance at the front page.',
		'/invited': 'Invited — overlooked stories invited to repost.',
		'/newpoll': 'Create a poll. Enter a title for the question and the choices, then submit.',
		'/leaders': 'Leaders — users with the highest karma.',
		'/lists': 'Lists — links to various listing pages.',
		'/from': 'From — posts from a specific domain only.',
		'/item/[id]': 'A story (post) detail page. The body, votes, and comments all live here.',
		'/comment/[id]': "A single comment's page. Showing this one comment on its own; use context / parent to move around it.",
		'/login': 'Log in or sign up. Posting, voting, and commenting need an account.',
		'/signup': 'Sign up. Pick a username and password to create your account.',
		'/user/[id]': "A user's profile. See their karma, about, and activity.",
		'/user/[id]/submissions': "This user's submissions.",
		'/user/[id]/comments': "This user's comments.",
		'/user/[id]/favorites': "This user's favorites.",
		'/user/[id]/hidden': 'Stories you have hidden. Only you can see this.',
		'/search': 'Search page. Find stories and comments by keyword; narrow with All / Stories / Comments.',
		'/faq': 'FAQ — how to use Hacker Noroshi and the real Hacker News.',
		'/guidelines': 'Guidelines — etiquette for posts and comments.',
		'/api-docs': 'API — docs for the public API to fetch posts and comments programmatically.',
		'/noprocrast': 'noprocrast — about the HN setting that breaks up your usage after a while.',
		'/admin/ipban': 'Admin: manage IP bans (blocked addresses).',
		'/ipban': 'Check whether your IP is banned, and request an unban right here if it is.'
	}
};

/** コントロール近傍のヒント。キーは `画面.要素`。 */
const ASSIST_HINT: Record<Locale, Record<string, string>> = {
	ja: {
		'submit.title': 'タイトル。何を見せる／聞くのかを一行で。例：「◯◯という CLI を作った」。',
		'submit.url': 'リンクを共有する場合は URL を。本文で語るなら空のままで構いません。',
		'submit.text': '本文。質問や説明はこちらに。URL を空にすると本文での投稿になります。',
		'submit.story-type': '種別。投稿の種類です。「質問」を選ぶと Ask、「作ったもの」を選ぶと Show になります。',
		'submit.submit': '押すと投稿され、その投稿ページへ移動します。',
		'newpoll.title': 'アンケートのタイトル。何を聞きたいかを一行で。例：「好きなエディタは？」。',
		'newpoll.text': '補足の本文（任意）。質問の背景や前提があれば書いておきましょう。',
		'newpoll.options': '選択肢。1行に1つずつ書きます。空行は無視されます。例：Vim / Emacs / VS Code。',
		'newpoll.submit': '押すとアンケートが投稿され、その投稿ページへ移動します。',
		'login.username': 'ユーザー名。既にアカウントがある人はここに入力します。',
		'login.password': 'パスワード。登録時に決めたものを入力します。',
		'login.submit': '押すとログインします。',
		'signup.username': '新しいユーザー名。これから登録する人はここで好きな名前を決めます。',
		'signup.password': '新しいパスワード。忘れないものを設定しましょう。',
		'signup.submit': '押すとアカウントが作られ、ログインした状態になります。',
		// 一覧の描画先頭可視行に1回だけ出す行コントロールの解説（StoryList が firstVisibleId の行に assistFirst を渡す）。
		// #172: 旧「story.controls」1段落を要素単位に分割。各ヒントはそのボタン/リンクの直下にフロート表示する
		// （.assist-hint-float、app.css）。画面の和名ラベルに「和名（英語）」で併記し、UI の語とアシストの語を
		// 一致させる（#170 の方針を継承）。downvote 無しルール等、個別ボタンに紐付かない余談は削った。
		'story.upvote': '▲ は upvote（投票）。良いと思った投稿を押し上げます。',
		'story.hide': '非表示（hide）：この投稿を自分の一覧から消します。',
		'story.un-hide': '非表示解除（un-hide）：この一覧に戻し、通常の投稿として再表示します。',
		'story.flag': '通報（flag）：規約違反を運営に知らせます。',
		'story.comments': '「2コメント」のような件数リンクから議論（コメント）に入れます。',
		// /item のストーリー操作行・コメント行。旧「item.controls」1段落を同じく要素単位に分割（#172）。
		// upvote は本体▲ボタン直下、favorite/hide/flag/edit/delete は item-meta 行の各リンク直下、
		// comment-toggle/reply は連呼を避けるため最初のコメント行にだけ1回出す。
		'item.upvote': '▲ は upvote（投票）。良いと思った投稿を押し上げます。',
		'item.favorite': 'お気に入り（favorite）：あなたのプロフィールの favorites に登録します。',
		'item.hide': '非表示（hide）：この投稿を一覧から隠します。',
		'item.flag': '通報（flag）：規約違反を運営に知らせます。',
		'item.edit': '編集（edit）：投稿から2時間だけ内容を書き換えられます（本家 HN と同じ編集期限）。',
		'item.delete': '削除（delete）：本文が [deleted] に置き換わります（取り消せません）。',
		'item.pool': 'プール（pool）：管理者だけが見える操作です。この投稿をフロントページ再掲の候補（pool）に入れます。',
		'item.unpool': 'プール解除（unpool）：管理者だけが見える操作です。この投稿を pool から外します。',
		'item.invite': '招待（invite）：管理者だけが見える操作です。見過ごされた投稿として、再投稿へ招待したことを記録します。',
		'item.comment-toggle': '[–] でこのコメントの返信をたたみ、[+] で開き直せます。',
		'item.reply': '返信（reply）：このコメントに返信します。',
		// #175: /comment/[id]（コメント単独表示）のアクション行（upvote/edit/flag/vouch）用。
		// item.* と同じトーンだが、対象が「投稿」ではなく「コメント」であることに合わせて文言を書き分ける。
		'comment.upvote': '▲ は upvote（投票）。良いと思ったコメントを押し上げます。',
		'comment.edit': '編集（edit）：コメントから2時間だけ内容を書き換えられます（本家 HN と同じ編集期限）。',
		'comment.flag': '通報（flag）：規約違反を運営に知らせます。',
		'comment.vouch': '復活（vouch）：通報（flag）の蓄積で dead になったコメントを取り消し、また表示させます。',
		// 右下ドック（ⓘ＋アシストスイッチ）の真上に左揃えで1回（#170 で最上部から移設）。
		// ドックのものだけを短く説明する。言語については「右上はサイトの言語、ドックは
		// 解説の言語、互いに独立」を1文で教える（2026-12-05 の言語分離）。カルマは
		// meta.karma に分離し、ログイン中（= 実際に (123) が見える）ときだけ layout が
		// 後段に足す。左揃えなのは、右寄せの長文は読みにくく、短い文の並びを自然な
		// 行頭で読ませるため（2026-12-04 UI改善）。
		'meta.controls':
			'ⓘ はこのサイトの目的の説明へ。「アシスト」をオフにすると解説が消え、本家と同じ画面に戻ります。サイトの表示言語は右上、解説の言語はこのドックの言語名の並びから切り替えられ、互いに影響しません。',
		'meta.karma': 'ヘッダの名前の右の (123) はカルマ（評価点）です。'
	},
	en: {
		'submit.title': 'Title. One line describing what you made or ask. e.g. "I built a CLI called X".',
		'submit.url': 'Add a URL if you are sharing a link. Leave it empty to post text instead.',
		'submit.text': 'Body. Put your question or explanation here. Empty URL means a text post.',
		'submit.story-type': 'Type. Pick what kind of post this is — Ask for a question, Show for something you made.',
		'submit.submit': 'Posts your submission and takes you to its page.',
		'newpoll.title': 'Poll title. One line for what you want to ask. e.g. "What is your favorite editor?".',
		'newpoll.text': 'Optional body. Add any context or background for the question.',
		'newpoll.options': 'Choices. One per line; empty lines are ignored. e.g. Vim / Emacs / VS Code.',
		'newpoll.submit': 'Posts the poll and takes you to its page.',
		'login.username': 'Username. If you already have an account, enter it here.',
		'login.password': 'Password. Enter the one you set when you registered.',
		'login.submit': 'Logs you in.',
		'signup.username': 'New username. If you are registering, pick any name you like here.',
		'signup.password': 'New password. Choose one you will not forget.',
		'signup.submit': 'Creates your account and logs you in.',
		'story.upvote': 'The ▲ is upvote — push up posts you like.',
		'story.hide': 'hide removes this post from your list.',
		'story.un-hide': 'un-hide brings this post back to that list, showing it as a normal post again.',
		'story.flag': 'flag reports a rule violation to the mods.',
		'story.comments': "The link with the comment count (e.g. '2 comments') opens the discussion.",
		'item.upvote': 'The ▲ is upvote — push up posts you like.',
		'item.favorite': "favorite bookmarks this post to your profile's favorites.",
		'item.hide': 'hide removes this post from your list.',
		'item.flag': 'flag reports a rule violation to the mods.',
		'item.edit':
			'edit lets you change the post — only within 2 hours of posting (same window as the real HN).',
		'item.delete': 'delete replaces the text with [deleted] (cannot be undone).',
		'item.pool': 'pool (admins only) adds this post to the second-chance pool for the front page.',
		'item.unpool': 'unpool (admins only) removes this post from the pool.',
		'item.invite': 'invite (admins only) records this overlooked post as invited to repost.',
		'item.comment-toggle': "[–] collapses this comment's replies; [+] reopens them.",
		'item.reply': 'reply lets you respond to this comment.',
		'comment.upvote': 'The ▲ is upvote — push up comments you like.',
		'comment.edit':
			'edit lets you change the comment — only within 2 hours of posting (same window as the real HN).',
		'comment.flag': 'flag reports a rule violation to the mods.',
		'comment.vouch':
			'vouch reverses being marked dead from flags, making the comment visible again.',
		'meta.controls':
			'The ⓘ opens an explanation of what this site is for. Turn "Assist" off and the guides disappear, leaving the plain screen of the real Hacker News. The site language switches at the top-right; the guide language switches from the list of language names in this dock — the two are independent.',
		'meta.karma': 'The number (123) next to your name in the header is your karma (reputation).'
	}
};

/** 画面の解説（無ければ空文字）。引数は `page.route.id`（例: `/`, `/item/[id]`, `/user/[id]`）。 */
export function assistIntro(routeId: string | null | undefined, locale: Locale): string {
	if (!routeId) return '';
	return ASSIST_INTRO[locale][routeId] ?? '';
}

/** コントロールのヒント（無ければ空文字）。 */
export function assistHint(key: string, locale: Locale): string {
	return ASSIST_HINT[locale][key] ?? '';
}

/** 右下スイッチのラベル。 */
const ASSIST_SWITCH_LABEL: Record<Locale, string> = {
	ja: 'アシスト',
	en: 'Assist'
};

export function assistSwitchLabel(locale: Locale): string {
	return ASSIST_SWITCH_LABEL[locale];
}

/** 右下「このサイトの目的」リンクのラベル（ツールチップ/aria）。 */
const ASSIST_ABOUT_LABEL: Record<Locale, string> = {
	ja: 'このサイトはなに？ — ハッカーのろしの目的',
	en: 'What is Hacker Noroshi? — why it exists'
};

export function assistAboutLabel(locale: Locale): string {
	return ASSIST_ABOUT_LABEL[locale];
}

/** 「このサイトの目的」記事（llll-ll）の URL。ロケール別。 */
const ASSIST_ABOUT_URL: Record<Locale, string> = {
	ja: 'https://llll-ll.com/ja/posts/hacker-noroshi/',
	en: 'https://llll-ll.com/posts/hacker-noroshi/'
};

export function assistAboutUrl(locale: Locale): string {
	return ASSIST_ABOUT_URL[locale];
}
