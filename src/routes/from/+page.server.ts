import type { PageServerLoad } from './$types';
import { getDB, getStoriesByDomain, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds } from '$lib/server/db';
import { fetchListWindow, sanitizeListPage } from '$lib/server/list-window';
import { extractDomain } from '$lib/ranking';

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const rawSite = url.searchParams.get('site') ?? '';
	const site = rawSite.trim().toLowerCase().replace(/^www\./, '');
	if (!site) {
		// HN 同様、引数なしでは空ページを返す
		return {
			site: null,
			stories: [],
			page: 1,
			hasMore: false,
			votedIds: [],
			flaggedIds: []
		};
	}
	const page = sanitizeListPage(url.searchParams.get('p'));

	const showdead = locals.user?.showdead === 1;

	let hiddenIds: Set<number> = new Set();
	if (locals.user) {
		hiddenIds = await getHiddenStoryIds(db, locals.user.id);
	}

	// 先頭から累積取得し、ドメイン再フィルタと hidden フィルタの後に表示ウィンドウを切る（#195）。
	// ページ指定で60件ずつ取得すると31〜60件目が欠落する。
	// Re-filter by extracted domain (LIKE patterns can over-match path segments)
	const win = await fetchListWindow(
		(p, limit) => getStoriesByDomain(db, site, p, limit, showdead),
		page,
		(s) => extractDomain(s.url) === site && !hiddenIds.has(s.id)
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
		site,
		stories,
		page,
		hasMore: win.hasMore,
		votedIds: Array.from(votedIds),
		flaggedIds: Array.from(flaggedIds)
	};
};
