import type { PageServerLoad } from './$types';
import { getDB, getInvitedStories, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds } from '$lib/server/db';

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const page = parseInt(url.searchParams.get('p') || '1', 10);
	const showdead = locals.user?.showdead === 1;
	// 先頭から累積取得（page=1・limit=page*60）し、hidden フィルタ後に表示ウィンドウを切る。
	// 関数内 offset でページ単位に取得すると、フィルタで欠けた分だけ後続ページに欠落が出る。
	let stories = await getInvitedStories(db, 1, page * 60, showdead);

	let hiddenIds: Set<number> = new Set();
	if (locals.user) {
		hiddenIds = await getHiddenStoryIds(db, locals.user.id);
		stories = stories.filter((s) => !hiddenIds.has(s.id));
	}

	const hasMore = stories.length > page * 30;
	stories = stories.slice((page - 1) * 30, page * 30);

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
