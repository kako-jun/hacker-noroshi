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

	// pool 差し込み (#194): 1ページ目のときだけ、通常ランキングの表示分の末尾に
	// pool 投稿を最大3件ランダムで追加する。通常ランキングの順序には干渉しない。
	// 差し込みは純粋な追加: 通常分は pool の有無で減らさない（ログイン中は既に
	// 30件に slice 済み、未ログイン時は取得分そのまま最大60件）。
	// More リンクの有無（hasMore）は差し込み前の stories 件数で確定させる。
	const hasMore = stories.length === 30;
	if (page === 1) {
		const displayed = stories;
		// excludeIds は表示分 id のみ（ログイン時30件）。hidden の除外は
		// excludeHiddenForUserId のサブクエリに任せる（バインド上限対策・#194 M1）。
		const excludeIds = displayed.map((s) => s.id);
		const poolStories = await getRandomPoolStories(db, {
			excludeIds,
			excludeHiddenForUserId: locals.user?.id,
			limit: 3,
			showdead
		});
		if (poolStories.length > 0) {
			if (locals.user) {
				const [poolVotedIds, poolFlaggedIds] = await Promise.all([
					getVotedStoryIds(db, locals.user.id, poolStories.map((s) => s.id)),
					getFlaggedItemIds(db, locals.user.id, poolStories.map((s) => s.id), 'story')
				]);
				for (const id of poolVotedIds) votedIds.add(id);
				for (const id of poolFlaggedIds) flaggedIds.add(id);
			}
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
