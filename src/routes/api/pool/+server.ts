import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDB, getStoryById } from '$lib/server/db';
import { nowIsoSeconds } from '$lib/format';

// pool 選出 (#194)。本家 HN の second-chance pool 相当。
// 管理者（is_admin=1）のみ。トグル式: in_pool の入/外しで pooled_at を設定/クリアする。
// 対象は story のみ。dead な story は選出できない。
export const POST: RequestHandler = async ({ request, platform, locals }) => {
	if (!locals.user) {
		return json({ error: 'Not authenticated' }, { status: 401 });
	}

	if (locals.user.is_admin !== 1) {
		return json({ error: 'Admin only' }, { status: 403 });
	}

	const db = getDB(platform);
	const body = (await request.json()) as { itemId: unknown };
	const itemId = Number(body.itemId);

	if (!Number.isInteger(itemId) || itemId <= 0) {
		return json({ error: 'Invalid itemId' }, { status: 400 });
	}

	const story = await getStoryById(db, itemId);
	if (!story) {
		return json({ error: 'Item not found' }, { status: 404 });
	}
	if (story.dead) {
		return json({ error: 'Cannot pool a dead item' }, { status: 400 });
	}

	if (story.in_pool === 1) {
		await db
			.prepare('UPDATE stories SET in_pool = 0, pooled_at = NULL WHERE id = ?')
			.bind(itemId)
			.run();
		return json({ pooled: false });
	}

	await db
		.prepare('UPDATE stories SET in_pool = 1, pooled_at = ? WHERE id = ?')
		.bind(nowIsoSeconds(), itemId)
		.run();
	return json({ pooled: true });
};
