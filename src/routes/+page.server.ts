import type { PageServerLoad } from './$types';
import { getDB, getStories, getVotedStoryIds, getHiddenStoryIds, getFlaggedItemIds, getRandomPoolStories } from '$lib/server/db';

export const load: PageServerLoad = async ({ url, platform, locals }) => {
	const db = getDB(platform);
	const page = parseInt(url.searchParams.get('p') || '1', 10);
	const showdead = locals.user?.showdead === 1;
	let stories = await getStories(db, { orderBy: 'rank', page, limit: 60, showdead });

	let votedIds: Set<number> = new Set();
	let hiddenIds: Set<number> = new Set();
	let flaggedIds: Set<number> = new Set();
	if (locals.user) {
		[votedIds, hiddenIds, flaggedIds] = await Promise.all([
			getVotedStoryIds(db, locals.user.id, stories.map((s) => s.id)),
			getHiddenStoryIds(db, locals.user.id),
			getFlaggedItemIds(db, locals.user.id, stories.map((s) => s.id), 'story')
		]);
		stories = stories.filter((s) => !hiddenIds.has(s.id)).slice(0, 30);
	}

	// pool 差し込み (#194): 1ページ目のときだけ、通常ランキングの表示30件の末尾に
	// pool 投稿を最大3件ランダムで追加する。通常ランキングの順序には干渉しない。
	// More リンクの有無は差し込み前の表示件数で判定する（hasMore）。
	let hasMore = stories.length === 30;
	if (page === 1) {
		const displayed = stories.slice(0, 30);
		const excludeIds = [...displayed.map((s) => s.id), ...hiddenIds];
		const poolStories = await getRandomPoolStories(db, { excludeIds, limit: 3, showdead });
		if (poolStories.length > 0) {
			if (locals.user) {
				const [poolVotedIds, poolFlaggedIds] = await Promise.all([
					getVotedStoryIds(db, locals.user.id, poolStories.map((s) => s.id)),
					getFlaggedItemIds(db, locals.user.id, poolStories.map((s) => s.id), 'story')
				]);
				for (const id of poolVotedIds) votedIds.add(id);
				for (const id of poolFlaggedIds) flaggedIds.add(id);
			}
			hasMore = displayed.length === 30;
			stories = [...displayed, ...poolStories];
		}
	}

	return {
		stories,
		page,
		hasMore,
		votedIds: Array.from(votedIds),
		flaggedIds: Array.from(flaggedIds)
	};
};
