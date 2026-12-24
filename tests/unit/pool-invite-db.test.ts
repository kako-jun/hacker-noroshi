/**
 * Unit tests for pool / invited の DB 層 (Issue #194).
 *
 * 対象: src/lib/server/db.ts の getPoolStories / getInvitedStories /
 * getRandomPoolStories。
 *
 * D1 モックは #194 専用の helpers/pool-invite-mock-db.ts を使う
 * （共有 mock-db.ts の StoryRecord には in_pool 等が無いため）。
 * getRandomPoolStories のランダム性そのものは主張せず、件数と集合の性質だけを見る。
 */
import { describe, it, expect } from 'vitest';
import { getPoolStories, getInvitedStories, getRandomPoolStories } from '../../src/lib/server/db';
import { makePoolInviteMockDB, isoAt } from './helpers/pool-invite-mock-db';

const BASE = '2026-06-01T00:00:00Z';

/** pooled_at が秒単位でずれた pool 投稿を n 件（id=1 が最古、id=n が最新）。 */
function poolStories(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		in_pool: 1,
		pooled_at: isoAt(BASE, i + 1)
	}));
}

function invitedStories(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		invited: 1,
		invited_at: isoAt(BASE, i + 1)
	}));
}

describe('getPoolStories', () => {
	it('P1: in_pool=1 のみ返し、invited のみの story は含まない', async () => {
		const { db } = makePoolInviteMockDB({
			stories: [
				{ id: 1, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 1) },
				{ id: 2, user_id: 1, invited: 1, invited_at: isoAt(BASE, 2) },
				{ id: 3, user_id: 1 },
				{ id: 4, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 3), invited: 1, invited_at: isoAt(BASE, 4) }
			]
		});
		const rows = await getPoolStories(db);
		expect(rows.map((r) => r.id).sort()).toEqual([1, 4]);
	});

	it('P2: pooled_at 降順で返す', async () => {
		const { db } = makePoolInviteMockDB({ stories: poolStories(4) });
		const rows = await getPoolStories(db);
		expect(rows.map((r) => r.id)).toEqual([4, 3, 2, 1]);
	});

	it('P3: dead は showdead=false で除外し、true で含む', async () => {
		const fixture = [
			{ id: 1, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 1) },
			{ id: 2, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 2), dead: 1 }
		];
		const hidden = await getPoolStories(makePoolInviteMockDB({ stories: fixture }).db, 1, 30, false);
		expect(hidden.map((r) => r.id)).toEqual([1]);
		const shown = await getPoolStories(makePoolInviteMockDB({ stories: fixture }).db, 1, 30, true);
		expect(shown.map((r) => r.id)).toEqual([2, 1]);
	});

	it('P4: ページング境界（0件→空、limit 件数前後）', async () => {
		const empty = await getPoolStories(makePoolInviteMockDB({ stories: [] }).db);
		expect(empty).toEqual([]);

		const { db } = makePoolInviteMockDB({ stories: poolStories(3) });
		// limit ちょうど
		expect((await getPoolStories(db, 1, 3)).map((r) => r.id)).toEqual([3, 2, 1]);
		// limit 未満のページと、その次の空ページ
		expect((await getPoolStories(db, 1, 2)).map((r) => r.id)).toEqual([3, 2]);
		expect((await getPoolStories(db, 2, 2)).map((r) => r.id)).toEqual([1]);
		expect(await getPoolStories(db, 3, 2)).toEqual([]);
	});
});

describe('getInvitedStories', () => {
	it('I1: invited=1 のみ返し、pool のみの story は含まない', async () => {
		const { db } = makePoolInviteMockDB({
			stories: [
				{ id: 1, user_id: 1, invited: 1, invited_at: isoAt(BASE, 1) },
				{ id: 2, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 2) },
				{ id: 3, user_id: 1 }
			]
		});
		const rows = await getInvitedStories(db);
		expect(rows.map((r) => r.id)).toEqual([1]);
	});

	it('I2: invited_at 降順で返す', async () => {
		const { db } = makePoolInviteMockDB({ stories: invitedStories(4) });
		const rows = await getInvitedStories(db);
		expect(rows.map((r) => r.id)).toEqual([4, 3, 2, 1]);
	});

	it('I3: dead は showdead=false で除外し、true で含む', async () => {
		const fixture = [
			{ id: 1, user_id: 1, invited: 1, invited_at: isoAt(BASE, 1) },
			{ id: 2, user_id: 1, invited: 1, invited_at: isoAt(BASE, 2), dead: 1 }
		];
		const hidden = await getInvitedStories(makePoolInviteMockDB({ stories: fixture }).db, 1, 30, false);
		expect(hidden.map((r) => r.id)).toEqual([1]);
		const shown = await getInvitedStories(makePoolInviteMockDB({ stories: fixture }).db, 1, 30, true);
		expect(shown.map((r) => r.id)).toEqual([2, 1]);
	});

	it('I4: ページング境界（0件→空、limit 件数前後）', async () => {
		expect(await getInvitedStories(makePoolInviteMockDB({ stories: [] }).db)).toEqual([]);
		const { db } = makePoolInviteMockDB({ stories: invitedStories(3) });
		expect((await getInvitedStories(db, 1, 2)).map((r) => r.id)).toEqual([3, 2]);
		expect((await getInvitedStories(db, 2, 2)).map((r) => r.id)).toEqual([1]);
		expect(await getInvitedStories(db, 3, 2)).toEqual([]);
	});
});

describe('getRandomPoolStories', () => {
	it('R1: pool 件数 0/1/2/3/4以上 → 返却 0/1/2/3/3 件（デフォルト limit=3）', async () => {
		for (const [poolCount, expected] of [
			[0, 0],
			[1, 1],
			[2, 2],
			[3, 3],
			[4, 3],
			[7, 3]
		] as const) {
			const { db } = makePoolInviteMockDB({ stories: poolStories(poolCount) });
			const rows = await getRandomPoolStories(db);
			expect(rows.length, `pool=${poolCount}`).toBe(expected);
		}
	});

	it('R2: 返却は全て in_pool=1 で、重複が無い', async () => {
		const { db } = makePoolInviteMockDB({ stories: poolStories(6) });
		const rows = await getRandomPoolStories(db, { limit: 3 });
		expect(rows.every((r) => r.in_pool === 1)).toBe(true);
		expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
	});

	it('R3: excludeIds の id は返らず、除外後に残りが少なければその件数だけ返す', async () => {
		const { db } = makePoolInviteMockDB({ stories: poolStories(4) });
		const rows = await getRandomPoolStories(db, { excludeIds: [1, 2, 3] });
		expect(rows.map((r) => r.id)).toEqual([4]);

		const none = await getRandomPoolStories(db, { excludeIds: [1, 2, 3, 4] });
		expect(none).toEqual([]);
	});

	it('R4: dead は showdead で切り替わる', async () => {
		const fixture = [
			{ id: 1, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 1) },
			{ id: 2, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 2), dead: 1 },
			{ id: 3, user_id: 1, in_pool: 1, pooled_at: isoAt(BASE, 3), dead: 1 }
		];
		const hidden = await getRandomPoolStories(makePoolInviteMockDB({ stories: fixture }).db, {
			limit: 10
		});
		expect(hidden.map((r) => r.id)).toEqual([1]);
		const shown = await getRandomPoolStories(makePoolInviteMockDB({ stories: fixture }).db, {
			limit: 10,
			showdead: true
		});
		expect(shown.map((r) => r.id).sort()).toEqual([1, 2, 3]);
	});

	it('R5: excludeIds 空・options 省略でも動作する', async () => {
		const { db } = makePoolInviteMockDB({ stories: poolStories(2) });
		expect((await getRandomPoolStories(db)).length).toBe(2);
		expect((await getRandomPoolStories(db, {})).length).toBe(2);
		expect((await getRandomPoolStories(db, { excludeIds: [] })).length).toBe(2);
	});

	it('R6: invited のみの story は pool 候補に入らない', async () => {
		const { db } = makePoolInviteMockDB({
			stories: [{ id: 1, user_id: 1, invited: 1, invited_at: isoAt(BASE, 1) }]
		});
		expect(await getRandomPoolStories(db)).toEqual([]);
	});
});
