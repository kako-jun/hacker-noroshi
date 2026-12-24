import type { PageServerLoad } from './$types';
import { getDB, getInvitedStories, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds } from '$lib/server/db';

// /pool の load と同型（取得関数だけが違う）。変更時は両方を揃えること。
const PAGE_SIZE = 30;
// hidden top-up 込みの総取得上限（#194 S6）。
const MAX_FETCH = 600;

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	// page のサニタイズ: NaN・1未満は 1、上限は 100 でキャップ（#194 S6）。
	const rawPage = parseInt(url.searchParams.get('p') || '1', 10);
	const page = Number.isNaN(rawPage) || rawPage < 1 ? 1 : Math.min(rawPage, 100);
	const showdead = locals.user?.showdead === 1;

	let hiddenIds: Set<number> = new Set();
	if (locals.user) {
		hiddenIds = await getHiddenStoryIds(db, locals.user.id);
	}

	// 先頭から累積取得し、hidden フィルタ後に表示ウィンドウを切る。
	// 関数内 offset でページ単位に取得すると、フィルタで欠けた分だけ後続ページに欠落が出る。
	// hidden が多くて表示ウィンドウ（page*30）を満たせず、まだ先がある可能性
	// （取得件数が要求 limit に達している）場合は limit を広げて再取得する
	// bounded な top-up を行う（総取得上限 MAX_FETCH。それでも満たなければ
	// hasMore=false で確定する・#194 S6）。
	let limit = Math.min(page * 60, MAX_FETCH);
	let fetched = await getInvitedStories(db, 1, limit, showdead);
	let stories = fetched.filter((s) => !hiddenIds.has(s.id));
	while (stories.length < page * PAGE_SIZE && fetched.length === limit && limit < MAX_FETCH) {
		limit = Math.min(limit * 2, MAX_FETCH);
		fetched = await getInvitedStories(db, 1, limit, showdead);
		stories = fetched.filter((s) => !hiddenIds.has(s.id));
	}

	const hasMore = stories.length > page * PAGE_SIZE;
	stories = stories.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	// voted / flagged は表示ウィンドウ分（最大30件）の id だけ取得する。
	// 累積取得した全件分を取得すると D1 のバインド上限（100/クエリ）を超え得る（#194 M1）。
	let votedIds: Set<number> = new Set();
	let flaggedIds: Set<number> = new Set();
	if (locals.user) {
		[votedIds, flaggedIds] = await Promise.all([
			getVotedStoryIds(db, locals.user.id, stories.map((s) => s.id)),
			getFlaggedItemIds(db, locals.user.id, stories.map((s) => s.id), 'story')
		]);
	}

	return {
		stories,
		page,
		hasMore,
		votedIds: Array.from(votedIds),
		flaggedIds: Array.from(flaggedIds)
	};
};
