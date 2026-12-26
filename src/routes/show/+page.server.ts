import type { PageServerLoad } from './$types';
import { getDB, getStories, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds } from '$lib/server/db';
import { fetchListWindow, sanitizeListPage } from '$lib/server/list-window';

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const page = sanitizeListPage(url.searchParams.get('p'));
	const showdead = locals.user?.showdead === 1;

	let hiddenIds: Set<number> = new Set();
	if (locals.user) {
		hiddenIds = await getHiddenStoryIds(db, locals.user.id);
	}

	// 先頭から累積取得し、hidden フィルタ後に表示ウィンドウを切る（#195）。
	// ページ指定で60件ずつ取得すると31〜60件目が欠落する。
	const win = await fetchListWindow(
		(p, limit) => getStories(db, { type: 'show', orderBy: 'rank', page: p, limit, showdead }),
		page,
		(s) => !hiddenIds.has(s.id)
	);
	// ログイン時は30件ウィンドウ、未ログイン時は従来どおり60件ブロックで表示する。
	let stories = locals.user ? win.items : win.all.slice((page - 1) * 60, page * 60);

	// voted / flagged は表示分の id だけ取得する（バインド上限対策・#194 M1）。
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
		votedIds: Array.from(votedIds),
		flaggedIds: Array.from(flaggedIds)
	};
};
