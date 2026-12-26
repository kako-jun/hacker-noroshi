import type { PageServerLoad } from './$types';
import { getDB, getBestComments, getCommentVoteStates, getFlaggedItemIds } from '$lib/server/db';
import { fetchListWindow, sanitizeListPage } from '$lib/server/list-window';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const page = sanitizeListPage(url.searchParams.get('p'));
	const showdead = locals.user?.showdead === 1;

	// 先頭から累積取得し、表示ウィンドウを切る（#195）。
	// ページ指定で60件ずつ取得すると31〜60件目が欠落する。
	const win = await fetchListWindow(
		(p, limit) =>
			getBestComments(db, {
				sinceMs: THIRTY_DAYS_MS,
				page: p,
				limit,
				currentUserId: locals.user?.id,
				showdead
			}),
		page
	);
	const comments = win.items;

	let commentVoteStates: Map<number, 'up' | 'down'> = new Map();
	let flaggedCommentIds: Set<number> = new Set();
	if (locals.user) {
		[commentVoteStates, flaggedCommentIds] = await Promise.all([
			getCommentVoteStates(db, locals.user.id, comments.map((c) => c.id)),
			getFlaggedItemIds(db, locals.user.id, comments.map((c) => c.id), 'comment')
		]);
	}

	return {
		comments,
		commentVoteStates: Object.fromEntries(commentVoteStates),
		flaggedCommentIds: Array.from(flaggedCommentIds),
		page,
		hasMore: win.hasMore
	};
};
