import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDB, getStoryById } from '$lib/server/db';
import { nowIsoSeconds } from '$lib/format';

// invite 選出 (#194)。本家 HN の invited 相当（見過ごされたリンクを再投稿へ招待する）。
// 管理者（is_admin=1）のみ。一方向のみ: invited=1 / invited_at を設定し、解除はしない。
// 既に招待済みの場合は invited_at を保持したまま成功を返す（冪等。dead 化した後でも同様）。
// 対象は story のみ。新規の招待は dead な story にはできない。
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

	const story = await getStoryById(db, itemId);
	if (!story) {
		return json({ error: 'Item not found' }, { status: 404 });
	}

	if (story.invited !== 1) {
		if (story.dead) {
			return json({ error: 'Cannot invite a dead item' }, { status: 400 });
		}
		await db
			.prepare('UPDATE stories SET invited = 1, invited_at = ? WHERE id = ?')
			.bind(nowIsoSeconds(), itemId)
			.run();
	}
	return json({ invited: true });
};
