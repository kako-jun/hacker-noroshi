import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDB, getStoryById } from '$lib/server/db';
import { nowIsoSeconds } from '$lib/format';

// pool 選出 (#194)。本家 HN の second-chance pool 相当。
// 管理者（is_admin=1）のみ。トグル式: in_pool の入/外しで pooled_at を設定/クリアする。
// 対象は story のみ。dead な story は pool に入れられないが、既に pool 入りの
// story を外す操作は dead でも許可する（掃除ができるように）。
// トグルは条件付き UPDATE 1文で原子的に行う（事前 SELECT の in_pool で分岐すると
// 競合時に逆トグルし得るため・#194 レビュー S1）。pooled_at の CASE 内の in_pool
// 参照は更新前の値で評価される（SQLite の UPDATE セマンティクス）。
export const POST: RequestHandler = async ({ request, platform, locals }) => {
	if (!locals.user) {
		return json({ error: 'Not authenticated' }, { status: 401 });
	}

	if (locals.user.is_admin !== 1) {
		return json({ error: 'Admin only' }, { status: 403 });
	}

	const db = getDB(platform);
	let itemId: unknown;
	try {
		const body = (await request.json()) as { itemId?: unknown } | null;
		itemId = body?.itemId;
	} catch {
		return json({ error: 'Invalid itemId' }, { status: 400 });
	}

	if (typeof itemId !== 'number' || !Number.isInteger(itemId) || itemId <= 0) {
		return json({ error: 'Invalid itemId' }, { status: 400 });
	}

	const result = await db
		.prepare(
			`UPDATE stories SET in_pool = CASE WHEN in_pool = 1 THEN 0 ELSE 1 END, pooled_at = CASE WHEN in_pool = 1 THEN NULL ELSE ? END WHERE id = ? AND (in_pool = 1 OR dead = 0)`
		)
		.bind(nowIsoSeconds(), itemId)
		.run();

	if ((result.meta?.changes ?? 0) === 0) {
		// 変更行数 0 は「story が無い」か「dead への新規 pool 試行」のどちらか。
		// 事後 SELECT で切り分ける。
		const story = await getStoryById(db, itemId);
		if (!story) {
			return json({ error: 'Item not found' }, { status: 404 });
		}
		return json({ error: 'Cannot pool a dead item' }, { status: 400 });
	}

	const story = await getStoryById(db, itemId);
	return json({ pooled: story?.in_pool === 1 });
};
