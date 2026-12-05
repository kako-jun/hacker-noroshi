import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';
import {
	assistAboutLabel,
	assistAboutUrl,
	assistHint,
	assistIntro,
	assistLangOptionTitle,
	assistLangSelectorLabel,
	assistSwitchLabel
} from '../../src/lib/assist';
import { LOCALES } from '../../src/lib/i18n';
import { UI_LABELS } from '../../src/lib/i18n';

/**
 * fs で src/routes を走査し、`+page.svelte` を持つディレクトリから SvelteKit の route id を導出する。
 * 例: src/routes/+page.svelte → '/'、src/routes/user/[id]/favorites/+page.svelte → '/user/[id]/favorites'。
 * 動的セグメント（[id] 等）はそのまま維持。グループルート（(...)）があればパスから除去する。
 * このリポには現状グループルートは無いが、将来追加されても route id が正しく導出されるよう対応する。
 */
function discoverRouteIds(): string[] {
	const routesRoot = fileURLToPath(new URL('../../src/routes', import.meta.url));
	const ids = new Set<string>();

	function walk(dir: string): void {
		const entries = readdirSync(dir, { withFileTypes: true });
		if (entries.some((e) => e.isFile() && e.name === '+page.svelte')) {
			const rel = relative(routesRoot, dir);
			const segments = rel
				.split(sep)
				.filter((s) => s.length > 0)
				// グループルート (foo) は route id に現れないので除去する。
				.filter((s) => !(s.startsWith('(') && s.endsWith(')')));
			ids.add(segments.length === 0 ? '/' : '/' + segments.join('/'));
		}
		for (const e of entries) {
			if (e.isDirectory()) walk(join(dir, e.name));
		}
	}

	walk(routesRoot);
	return [...ids].sort();
}

/**
 * #160: アシストトグル横の常設インフォ ⓘ リンク。
 * assistAboutUrl / assistAboutLabel はロケール別の純関数なので単体で固定できる。
 * URL は ja のみ `/ja/` prefix を付け、それ以外（en）は prefix 無しへ fallthrough する。
 */
describe('assistAboutUrl', () => {
	it("'ja' は /ja/posts/hacker-noroshi/ を含む ja URL を返す", () => {
		const url = assistAboutUrl('ja');
		expect(url).toBe('https://llll-ll.com/ja/posts/hacker-noroshi/');
		expect(url).toContain('/ja/posts/hacker-noroshi/');
	});

	it("'en' は ja prefix 無しの /posts/hacker-noroshi/ を返す", () => {
		const url = assistAboutUrl('en');
		expect(url).toBe('https://llll-ll.com/posts/hacker-noroshi/');
		expect(url).not.toContain('/ja/');
	});

	it("ja 以外は en と同じ（locale fallthrough）", () => {
		// LOCALES は 'en' | 'ja' の2つだが、ロジックは ja 判定のみで他は全部 else 枝に落ちる。
		expect(assistAboutUrl('en')).toBe(assistAboutUrl('en'));
		expect(assistAboutUrl('en')).not.toBe(assistAboutUrl('ja'));
	});
});

describe('assistAboutLabel', () => {
	it("ja と en で異なる文字列を返す", () => {
		expect(assistAboutLabel('ja')).not.toBe(assistAboutLabel('en'));
	});

	it("ja は日本語ラベル（「目的」を含む）", () => {
		const label = assistAboutLabel('ja');
		expect(label).toContain('目的');
		expect(label).toBe('このサイトはなに？ — ハッカーのろしの目的');
	});

	it("en は英語ラベル（'Hacker Noroshi' を含む）", () => {
		const label = assistAboutLabel('en');
		expect(label).toContain('Hacker Noroshi');
		expect(label).toBe('What is Hacker Noroshi? — why it exists');
	});
});

/**
 * 対称性の確認: 右下スイッチ本体のラベル（既存だが unit が無かったので軽く添える）。
 */
describe('assistSwitchLabel', () => {
	it("ja は「アシスト」", () => {
		expect(assistSwitchLabel('ja')).toBe('アシスト');
	});

	it("en は 'Assist'", () => {
		expect(assistSwitchLabel('en')).toBe('Assist');
	});
});

/**
 * A. 全ルート intro 網羅ガード（#170）。
 * fs で src/routes を走査して全 route id を導出し、公開 API `assistIntro` 越しに
 * ja/en 両方の intro が「非空」かつ「ja・en で集合が完全一致」であることを保証する。
 * 将来ルートを足したのに intro を付け忘れたら（または ja/en 片方だけ書いたら）即座に落ちる。
 * 内部辞書 ASSIST_INTRO には依存せず、公開関数だけで検証する。
 */
describe('assistIntro は全ルートを網羅する', () => {
	const routeIds = discoverRouteIds();

	it('src/routes から route id を1件以上導出できる（走査の健全性チェック）', () => {
		// 取りこぼし／パス導出バグで空配列になると後続の網羅ガードが空回りするので先に確認する。
		expect(routeIds.length).toBeGreaterThan(0);
		// ルート '/' は必ず存在する。
		expect(routeIds).toContain('/');
	});

	it('全 route id に ja の intro がある（非空文字列）', () => {
		const missing = routeIds.filter((id) => assistIntro(id, 'ja').trim() === '');
		expect(missing, `ja の intro が欠けている route id: ${JSON.stringify(missing)}`).toEqual([]);
	});

	it('全 route id に en の intro がある（非空文字列）', () => {
		const missing = routeIds.filter((id) => assistIntro(id, 'en').trim() === '');
		expect(missing, `en の intro が欠けている route id: ${JSON.stringify(missing)}`).toEqual([]);
	});

	it('ja と en で intro を持つ route id 集合が完全一致する（非対称検出）', () => {
		const jaIds = routeIds.filter((id) => assistIntro(id, 'ja').trim() !== '').sort();
		const enIds = routeIds.filter((id) => assistIntro(id, 'en').trim() !== '').sort();
		const jaOnly = jaIds.filter((id) => !enIds.includes(id));
		const enOnly = enIds.filter((id) => !jaIds.includes(id));
		expect(
			{ jaOnly, enOnly },
			`intro が ja/en で非対称: ja のみ=${JSON.stringify(jaOnly)} en のみ=${JSON.stringify(enOnly)}`
		).toEqual({ jaOnly: [], enOnly: [] });
	});
});

/**
 * B. 併記ルールの軽い回帰（#170）。
 * ja ヒントは画面の和名ラベルと英語を「和名（英語）」で併記する。UI 上の語とアシストの語を一致させ、
 * かつ英語へのデビュー練習にする狙い。en 側は英語のままで日本語を混ぜない（ロケール分離）。
 * #172 で story.controls / item.controls（1段落に複数概念を詰め込んだ画面単位キー）を要素単位のキーへ
 * 分割したので、ここも新キーで検証する。
 */
describe('assistHint の和名併記とロケール分離', () => {
	it("story.hide(ja) は『非表示（hide）』を併記する", () => {
		expect(assistHint('story.hide', 'ja')).toContain('非表示（hide）');
	});

	it("story.flag(ja) は『通報（flag）』を併記する", () => {
		expect(assistHint('story.flag', 'ja')).toContain('通報（flag）');
	});

	// #172 must 2: /user/[id]/hidden の un-hide ボタンに hide の説明（逆の意味）が出ていた事故の回帰ガード。
	// story.hide と story.un-hide は文言が入れ替わっても検知できるよう、互いに含んではいけない文言も見る。
	it("story.un-hide(ja) は『非表示解除（un-hide）』を併記し、story.hide の文言（自分の一覧から消します）は含まない", () => {
		const hint = assistHint('story.un-hide', 'ja');
		expect(hint).toContain('非表示解除（un-hide）');
		expect(hint).not.toContain('この投稿を自分の一覧から消します');
	});

	it("story.hide(ja) は story.un-hide の文言（この一覧に戻し）を含まない", () => {
		expect(assistHint('story.hide', 'ja')).not.toContain('この一覧に戻し');
	});

	it("item.upvote(ja) は story.upvote と同じ『upvote（投票）』の説明を持つ", () => {
		expect(assistHint('item.upvote', 'ja')).toContain('▲ は upvote（投票）');
	});

	it("item.favorite/edit/delete/reply(ja) はそれぞれ『和名（英語）』を併記する", () => {
		expect(assistHint('item.favorite', 'ja')).toContain('お気に入り（favorite）');
		expect(assistHint('item.edit', 'ja')).toContain('編集（edit）');
		expect(assistHint('item.delete', 'ja')).toContain('削除（delete）');
		expect(assistHint('item.reply', 'ja')).toContain('返信（reply）');
	});

	it("item.favorite/edit/delete/reply(en) は英語のまま＝日本語ラベルを含まない（ロケール分離）", () => {
		const keys = ['item.favorite', 'item.edit', 'item.delete', 'item.reply'] as const;
		for (const key of keys) {
			const hint = assistHint(key, 'en');
			expect(hint).not.toBe('');
			expect(hint).not.toContain('お気に入り');
			expect(hint).not.toContain('編集');
			expect(hint).not.toContain('削除');
			expect(hint).not.toContain('返信');
		}
	});
});

/**
 * C. 要素単位への分割そのものの回帰ガード（#172）。
 * 旧 story.controls / item.controls（画面単位・1段落詰め込み）キーはもう存在せず、代わりに
 * ボタン/リンク単位の granular キーが揃っていることを保証する。将来また画面単位の1キーに
 * 巻き戻す（再び密集させる）リグレッションを検出する。
 */
describe('assistHint はコントロール要素単位に分割されている（#172）', () => {
	const granularKeys = [
		'story.upvote',
		'story.hide',
		'story.un-hide',
		'story.flag',
		'story.comments',
		'item.upvote',
		'item.favorite',
		'item.hide',
		'item.flag',
		'item.edit',
		'item.delete',
		'item.comment-toggle',
		'item.reply',
		// #175: /comment/[id] のアクション行（upvote/edit/flag/vouch）用に追加した granular キー。
		'comment.upvote',
		'comment.edit',
		'comment.flag',
		'comment.vouch'
	] as const;

	it('全 granular キーが ja/en 両方で非空文字を返す', () => {
		for (const key of granularKeys) {
			expect(assistHint(key, 'ja'), `ja: ${key}`).not.toBe('');
			expect(assistHint(key, 'en'), `en: ${key}`).not.toBe('');
		}
	});

	it('旧・画面単位キー story.controls / item.controls はもう存在しない（空文字＝未定義）', () => {
		expect(assistHint('story.controls', 'ja')).toBe('');
		expect(assistHint('item.controls', 'ja')).toBe('');
		expect(assistHint('story.controls', 'en')).toBe('');
		expect(assistHint('item.controls', 'en')).toBe('');
	});
});

/**
 * D. #175: /comment/[id]（コメント単独表示）のアクション行専用キー（comment.upvote/edit/flag/vouch）。
 * item.* と対になる新設キー群。item.* との対称性（U1）・コピペ取り違え回帰（U2）・ロケール分離（U3）を見る。
 */
describe('assistHint の comment.* キー（#175: /comment/[id] アクション行）', () => {
	// U1: item.* 側と対称に、ja は「和名（英語）」併記を持つ。
	it('comment.edit/flag/vouch(ja) はそれぞれ『和名（英語）』を併記する（item.* 側との対称性）', () => {
		expect(assistHint('comment.edit', 'ja')).toContain('編集（edit）');
		expect(assistHint('comment.flag', 'ja')).toContain('通報（flag）');
		expect(assistHint('comment.vouch', 'ja')).toContain('復活（vouch）');
	});

	// U2（事故回帰ガード）: #172 must-2 (story.hide/un-hide 取り違え) と同型のコピペ取り違え検出。
	// comment.upvote/edit は「コメント」を指す文言でなければならず、item.* 側の「投稿」語を含んではいけない。
	it('comment.upvote/edit(ja) は「コメント」を指し、item.* の「投稿」文言を含まない（コピペ取り違え回帰ガード）', () => {
		const upvote = assistHint('comment.upvote', 'ja');
		expect(upvote).toContain('コメント');
		expect(upvote).not.toContain('投稿');

		const edit = assistHint('comment.edit', 'ja');
		expect(edit).toContain('コメント');
		expect(edit).not.toContain('投稿');
	});

	// U3: en 側はロケール分離を維持し、日本語を含まない。
	it('comment.upvote/edit/flag/vouch(en) は英語のまま＝日本語を含まない（ロケール分離）', () => {
		const keys = ['comment.upvote', 'comment.edit', 'comment.flag', 'comment.vouch'] as const;
		for (const key of keys) {
			const hint = assistHint(key, 'en');
			expect(hint).not.toBe('');
			expect(hint).not.toContain('コメント');
			expect(hint).not.toContain('編集');
			expect(hint).not.toContain('通報');
			expect(hint).not.toContain('復活');
		}
	});
});

/**
 * E. #186: アシスト説明の改善（文言短縮・投稿種別ヒント新設・intro 締めの変更）の回帰ガード。
 * 旧文言の固有句が戻っていないことと、新文言の要点が揃っていることを公開関数越しに固定する。
 * 1テスト1観点（TC-U1〜TC-U8）。
 */
describe('assist の新文言（#186）', () => {
	// TC-U1: 新設キー submit.story-type が ja/en 両方で実在する（片ロケールだけの追加を検出）。
	it('TC-U1: submit.story-type は ja/en 両方とも非空（新設ヒントの実在）', () => {
		expect(assistHint('submit.story-type', 'ja')).not.toBe('');
		expect(assistHint('submit.story-type', 'en')).not.toBe('');
	});

	// TC-U2: 種別ヒントの内容。ja は UI の種別名と本家用語を結びつけ、en は日本語を混ぜない。
	it('TC-U2: submit.story-type(ja) は「質問」「作ったもの」「Ask」「Show」を含み、(en) は日本語の種別名を含まない', () => {
		const ja = assistHint('submit.story-type', 'ja');
		expect(ja).toContain('質問');
		expect(ja).toContain('作ったもの');
		expect(ja).toContain('Ask');
		expect(ja).toContain('Show');

		const en = assistHint('submit.story-type', 'en');
		expect(en).not.toContain('質問');
		expect(en).not.toContain('作ったもの');
	});

	// TC-U3: トップ intro の締め。旧版の投稿への誘い文句（ja「気軽に投稿してみましょう」/
	// en "try posting"）が戻っていないこと。
	it('TC-U3: トップ intro は新文言で、ja は「眺めてみましょう」で終わり旧締めを含まず、en は "try posting" を含まない', () => {
		const ja = assistIntro('/', 'ja');
		expect(ja.endsWith('眺めてみましょう。')).toBe(true);
		expect(ja).not.toContain('気軽に投稿してみましょう');

		const en = assistIntro('/', 'en');
		expect(en).not.toContain('try posting');
	});

	// TC-U4: story.comments は「何件のコメントか」が分かる件数リンクとして説明する。
	// 旧 ja の「このリンク」だけの表現（何のリンクか分からない）への巻き戻しを検出する。
	it('TC-U4: story.comments(ja) は「2コメント」を含み旧表現「このリンク」を含まず、(en) は件数への言及を含む', () => {
		const ja = assistHint('story.comments', 'ja');
		expect(ja).toContain('2コメント');
		expect(ja).not.toContain('このリンク');

		const en = assistHint('story.comments', 'en');
		expect(en.includes('comment count') || en.includes("'2 comments'")).toBe(true);
	});

	// TC-U5: meta.controls は短縮版。要点（ⓘ・オフで素の画面・2つの言語設定の独立）だけが残り、
	// 旧長文の固有句（ja「慣れたらオフにして、本家へデビューしましょう」/ en "graduate to the real thing"）は消えている。
	// 2026-12-05 の言語分離以降は「右上: サイトの言語、ドック: 解説の言語、互いに独立」を教える。
	it('TC-U5: meta.controls は新短縮文の要点を持ち、旧長文の固有句を含まない', () => {
		const ja = assistHint('meta.controls', 'ja');
		expect(ja).toContain('ⓘ');
		expect(ja).toContain('オフにすると');
		expect(ja).toContain('本家と同じ画面');
		expect(ja).toContain('サイトの表示言語は右上');
		expect(ja).toContain('言語名の並び');
		expect(ja).toContain('互いに影響しません');
		expect(ja).not.toContain('慣れたらオフにして、本家へデビューしましょう');

		const en = assistHint('meta.controls', 'en');
		expect(en).toContain('ⓘ');
		expect(en).toContain('Turn "Assist" off');
		expect(en).toContain('guides disappear');
		expect(en).toContain('top-right');
		expect(en).toContain('list of language names');
		expect(en).toContain('independent');
		expect(en).not.toContain('graduate to the real thing');
	});

	// TC-U6: カルマ説明は meta.karma 側に分離され、meta.controls へ混入していない
	// （layout はログイン時だけ meta.karma を後段に足すため、controls 側に (123) があると二重表示になる）。
	it('TC-U6: meta.karma は ja/en 両方非空で (123) を含み、meta.controls には (123) もカルマ説明も混入していない', () => {
		for (const locale of ['ja', 'en'] as const) {
			const karma = assistHint('meta.karma', locale);
			expect(karma, `meta.karma (${locale})`).not.toBe('');
			expect(karma).toContain('(123)');
		}
		expect(assistHint('meta.controls', 'ja')).not.toContain('(123)');
		expect(assistHint('meta.controls', 'en')).not.toContain('(123)');
		expect(assistHint('meta.controls', 'ja')).not.toContain('カルマ');
		expect(assistHint('meta.controls', 'en')).not.toContain('karma');
	});

	// TC-U7: UI_LABELS のキー集合が ja/en で完全一致する。#186 で削除した種別まわりの
	// 補助ラベルが片ロケールにだけ残るような非対称を検出する。
	it('TC-U7: UI_LABELS の ja/en キー集合が完全一致する', () => {
		const jaKeys = Object.keys(UI_LABELS.ja).sort();
		const enKeys = Object.keys(UI_LABELS.en).sort();
		const jaOnly = jaKeys.filter((k) => !enKeys.includes(k));
		const enOnly = enKeys.filter((k) => !jaKeys.includes(k));
		expect(
			{ jaOnly, enOnly },
			`UI_LABELS が ja/en で非対称: ja のみ=${JSON.stringify(jaOnly)} en のみ=${JSON.stringify(enOnly)}`
		).toEqual({ jaOnly: [], enOnly: [] });
	});

	// TC-U8: 未知キーは空文字という既存仕様の維持（TC-U1 と対で、実在キーの非空が
	// 「何を引いても非空」による空回りでないことを固定する）。
	it('TC-U8: 未知のヒントキーは ja/en とも空文字を返す（既存仕様の維持）', () => {
		expect(assistHint('no.such.key.exists', 'ja')).toBe('');
		expect(assistHint('no.such.key.exists', 'en')).toBe('');
	});
});

/**
 * C. 表記統一ガード（2026-12-06、kako の指摘）。
 * 解説文は「A = B」式の定義表記を使わず、コロンや自然な文章で書く。
 * - 辞書ファイル（src/lib/assist.ts）のどこにも全角イコール「＝」を置かない
 *   （コメント含め全面禁止にすることで、文字列への混入を機械的に防ぐ）。
 * - 公開 API 越しに引ける全 intro（全 route id × ja/en）と、ソースから列挙した
 *   全ヒントキー × ja/en の実文にも、イコール（「＝」と半角「=」の両方）を
 *   含めない（解説文に半角イコールの正当な用途は無いので全面禁止で担保する）。
 */
describe('解説文の表記統一（イコール定義式の禁止）', () => {
	const assistSource = readFileSync(
		fileURLToPath(new URL('../../src/lib/assist.ts', import.meta.url)),
		'utf8'
	);

	it('src/lib/assist.ts のどこにも「＝」が無い', () => {
		expect(assistSource).not.toContain('＝');
	});

	it('全 intro（全 route id × ja/en）にイコール定義式が無い', () => {
		const offenders: string[] = [];
		for (const id of discoverRouteIds()) {
			for (const locale of ['ja', 'en'] as const) {
				const text = assistIntro(id, locale);
				if (text.includes('＝') || text.includes('=')) offenders.push(`${locale}:${id}`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('全ヒント（ソースから列挙した全キー × ja/en）にイコール定義式が無い', () => {
		// キー候補は書式（インデント等）に依存しない緩いパターンで拾い、
		// 実際に assistHint が文を返すキーだけに絞る（候補の偽陽性の除去）。
		// ただし候補パターン自体から外れたキーの取りこぼし（偽陰性）はこの
		// 自己検証では検出できない。その保険として、キー数の下限を現行数に
		// 固定する（キーを足すときは下限も上げる。削る変更ではここも見直す）。
		const hintKeys = new Set<string>();
		for (const m of assistSource.matchAll(/'([a-z0-9]+(?:[._-][a-z0-9]+)+)':/g)) {
			if (assistHint(m[1], 'ja') !== '' || assistHint(m[1], 'en') !== '') {
				hintKeys.add(m[1]);
			}
		}
		expect(hintKeys.size).toBeGreaterThanOrEqual(34);
		const offenders: string[] = [];
		for (const key of hintKeys) {
			for (const locale of ['ja', 'en'] as const) {
				const text = assistHint(key, locale);
				if (text.includes('＝') || text.includes('=')) offenders.push(`${locale}:${key}`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('スイッチ/ⓘ/セレクタのラベル類にもイコール定義式が無い', () => {
		for (const locale of ['ja', 'en'] as const) {
			expect(assistSwitchLabel(locale)).not.toContain('＝');
			expect(assistSwitchLabel(locale)).not.toContain('=');
			expect(assistAboutLabel(locale)).not.toContain('＝');
			expect(assistAboutLabel(locale)).not.toContain('=');
			expect(assistLangSelectorLabel(locale)).not.toContain('＝');
			expect(assistLangSelectorLabel(locale)).not.toContain('=');
			for (const target of LOCALES) {
				expect(assistLangOptionTitle(target, locale)).not.toContain('＝');
				expect(assistLangOptionTitle(target, locale)).not.toContain('=');
			}
		}
	});
});
