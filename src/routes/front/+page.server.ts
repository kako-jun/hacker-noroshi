import type { PageServerLoad } from './$types';
import { getDB, getFrontPageStories, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds } from '$lib/server/db';
import { fetchListWindow, sanitizeListPage } from '$lib/server/list-window';

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const page = sanitizeListPage(url.searchParams.get('p'));

	// Default to yesterday UTC
	const dayParam = url.searchParams.get('day');
	let day: string;
	if (dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam)) {
		day = dayParam;
	} else {
		const yesterday = new Date();
		yesterday.setUTCDate(yesterday.getUTCDate() - 1);
		day = yesterday.toISOString().slice(0, 10);
	}

	const showdead = locals.user?.showdead === 1;

	let hiddenIds: Set<number> = new Set();
	if (locals.user) {
		hiddenIds = await getHiddenStoryIds(db, locals.user.id);
	}

	// 先頭から累積取得し、hidden フィルタ後に表示ウィンドウを切る（#195）。
	// ページ指定で60件ずつ取得すると31〜60件目が欠落する。
	// ウィンドウはログイン有無を問わず30件に切る＝未ログインでも30件になり、
	// ページ側の length===30 による More 判定が正しく働く（#147 レビュー）。
	const win = await fetchListWindow(
		(p, limit) => getFrontPageStories(db, day, p, limit, showdead),
		page,
		(s) => !hiddenIds.has(s.id)
	);
	const stories = win.items;

	// voted / flagged は表示ウィンドウ分の id だけ取得する（バインド上限対策・#194 M1）。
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
		day,
		votedIds: Array.from(votedIds),
		flaggedIds: Array.from(flaggedIds)
	};
};
