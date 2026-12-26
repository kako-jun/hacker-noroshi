/**
 * Unit tests for pool / invited のページ load とフロント差し込み (Issue #194).
 *
 * 対象:
 *   - src/routes/pool/+page.server.ts / src/routes/invited/+page.server.ts の load
 *     （累積取得 + hidden フィルタ + 30件ウィンドウ + hasMore）
 *   - src/routes/+page.server.ts の load（1ページ目末尾への pool 差し込み）
 *
 * D1 モックは helpers/pool-invite-mock-db.ts。getRandomPoolStories の RANDOM() は
 * モックでは保持順に再現されるため、差し込み分は「集合」として主張する。
 */
import { describe, it, expect } from 'vitest';
import type { StoryRow } from '../../src/lib/server/db';
import { makePoolInviteMockDB, isoAt } from './helpers/pool-invite-mock-db';

/** load の戻り値のうちテストで読む部分（PageServerLoad の戻り値は void を含む union になるため明示する）。 */
interface ListLoadData {
	stories: StoryRow[];
	page: number;
	hasMore: boolean;
	votedIds: number[];
	flaggedIds: number[];
}

const BASE = '2026-06-01T00:00:00Z';

type LoadUser = {
	id: number;
	username: string;
	karma: number;
	delay: number;
	noprocrast: number;
	maxvisit: number;
	minaway: number;
	showdead: number;
	last_visit: string | null;
	is_admin: number;
} | null;

function makeUser(overrides: Partial<NonNullable<LoadUser>> = {}): LoadUser {
	return {
		id: 42,
		username: 'reader',
		karma: 10,
		delay: 0,
		noprocrast: 0,
		maxvisit: 20,
		minaway: 180,
		showdead: 0,
		last_visit: null,
		is_admin: 0,
		...overrides
	};
}

function buildLoadEvent(db: D1Database, user: LoadUser, path: string) {
	return {
		url: new URL(`http://localhost${path}`),
		platform: { env: { DB: db } },
		locals: { user },
		params: {},
		route: { id: path.split('?')[0] },
		fetch: globalThis.fetch,
		cookies: {} as never,
		getClientAddress: () => '127.0.0.1',
		setHeaders: () => {},
		isDataRequest: false,
		isSubRequest: false,
		request: new Request(`http://localhost${path}`)
	};
}

async function callPoolLoad(db: D1Database, user: LoadUser, path: string) {
	const { load } = await import('../../src/routes/pool/+page.server');
	const event = buildLoadEvent(db, user, path) as unknown as Parameters<typeof load>[0];
	return (await load(event)) as unknown as ListLoadData;
}

async function callInvitedLoad(db: D1Database, user: LoadUser, path: string) {
	const { load } = await import('../../src/routes/invited/+page.server');
	const event = buildLoadEvent(db, user, path) as unknown as Parameters<typeof load>[0];
	return (await load(event)) as unknown as ListLoadData;
}

async function callFrontLoad(db: D1Database, user: LoadUser, path: string) {
	const { load } = await import('../../src/routes/+page.server');
	const event = buildLoadEvent(db, user, path) as unknown as Parameters<typeof load>[0];
	return (await load(event)) as unknown as ListLoadData;
}

/** /pool 用フィクスチャ: id=1 が最古、id=n が最新（pooled_at 秒ずらし）。 */
function poolFixture(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		in_pool: 1,
		pooled_at: isoAt(BASE, i + 1)
	}));
}

function invitedFixture(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		invited: 1,
		invited_at: isoAt(BASE, i + 1)
	}));
}

// /pool と /invited は load の構造が同型なので、同じシナリオを両方に適用する。
const listPages = [
	{ name: '/pool', fixture: poolFixture, call: callPoolLoad, path: '/pool' },
	{ name: '/invited', fixture: invitedFixture, call: callInvitedLoad, path: '/invited' }
] as const;

for (const lp of listPages) {
	describe(`load ${lp.name}`, () => {
		it('L1: 降順で表示される', async () => {
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(5) });
			const data = await lp.call(db, null, lp.path);
			expect(data.stories.map((s) => s.id)).toEqual([5, 4, 3, 2, 1]);
			expect(data.hasMore).toBe(false);
		});

		it('L2: 空でも空配列・hasMore=false を返す', async () => {
			const { db } = makePoolInviteMockDB({ stories: [] });
			const data = await lp.call(db, null, lp.path);
			expect(data.stories).toEqual([]);
			expect(data.hasMore).toBe(false);
		});

		it('L3: hidden の story は除外される', async () => {
			const user = makeUser();
			const { db } = makePoolInviteMockDB({
				stories: lp.fixture(4),
				hidden: [{ user_id: 42, story_id: 3 }]
			});
			const data = await lp.call(db, user, lp.path);
			expect(data.stories.map((s) => s.id)).toEqual([4, 2, 1]);
		});

		it('L4: showdead を尊重する（dead は showdead=1 のときだけ出る）', async () => {
			const fixture = [
				...lp.fixture(2),
				{
					id: 99,
					user_id: 1,
					dead: 1,
					...(lp.name === '/pool'
						? { in_pool: 1, pooled_at: isoAt(BASE, 99) }
						: { invited: 1, invited_at: isoAt(BASE, 99) })
				}
			];
			const anon = await lp.call(makePoolInviteMockDB({ stories: fixture }).db, null, lp.path);
			expect(anon.stories.map((s) => s.id)).not.toContain(99);

			const noDead = await lp.call(
				makePoolInviteMockDB({ stories: fixture }).db,
				makeUser({ showdead: 0 }),
				lp.path
			);
			expect(noDead.stories.map((s) => s.id)).not.toContain(99);

			const withDead = await lp.call(
				makePoolInviteMockDB({ stories: fixture }).db,
				makeUser({ showdead: 1 }),
				lp.path
			);
			expect(withDead.stories.map((s) => s.id)).toContain(99);
		});

		it('L5: 31件あるとき p=2 で31件目（最古）が出る', async () => {
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(31) });
			const data = await lp.call(db, null, `${lp.path}?p=2`);
			expect(data.page).toBe(2);
			expect(data.stories.map((s) => s.id)).toEqual([1]);
		});

		it('L6: 30件ちょうどで hasMore=false、31件で hasMore=true', async () => {
			const exact = await lp.call(
				makePoolInviteMockDB({ stories: lp.fixture(30) }).db,
				null,
				lp.path
			);
			expect(exact.stories.length).toBe(30);
			expect(exact.hasMore).toBe(false);

			const over = await lp.call(
				makePoolInviteMockDB({ stories: lp.fixture(31) }).db,
				null,
				lp.path
			);
			expect(over.stories.length).toBe(30);
			expect(over.hasMore).toBe(true);
		});

		it('L7: ?p=abc（NaN）は1ページ目として動作する', async () => {
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(5) });
			const data = await lp.call(db, null, `${lp.path}?p=abc`);
			expect(data.page).toBe(1);
			expect(data.stories.map((s) => s.id)).toEqual([5, 4, 3, 2, 1]);
			expect(data.hasMore).toBe(false);
		});

		it('L8: ?p=0 は1ページ目として動作する', async () => {
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(5) });
			const data = await lp.call(db, null, `${lp.path}?p=0`);
			expect(data.page).toBe(1);
			expect(data.stories.map((s) => s.id)).toEqual([5, 4, 3, 2, 1]);
			expect(data.hasMore).toBe(false);
		});

		it('L9: ?p=-1 は1ページ目として動作する', async () => {
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(5) });
			const data = await lp.call(db, null, `${lp.path}?p=-1`);
			expect(data.page).toBe(1);
			expect(data.stories.map((s) => s.id)).toEqual([5, 4, 3, 2, 1]);
			expect(data.hasMore).toBe(false);
		});

		it('L10: 初期取得幅の大半が hidden のとき top-up で表示ウィンドウが満たされる', async () => {
			// 全100件。初期取得（page×60=60件）は新しい順 id=100..41 で、
			// そのうち id=51..100（50件）を hidden にすると表示分は10件しか残らない。
			// top-up で取得幅が120件に広がると未 hidden の id=50..1 が届き、
			// 表示ウィンドウ30件（id=50..21）が満たされる。
			const hidden = Array.from({ length: 50 }, (_, i) => ({
				user_id: 42,
				story_id: 51 + i
			}));
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(100), hidden });
			const data = await lp.call(db, makeUser(), lp.path);
			expect(data.page).toBe(1);
			expect(data.stories.map((s) => s.id)).toEqual(
				Array.from({ length: 30 }, (_, i) => 50 - i)
			);
			// 未 hidden は50件あるので、ウィンドウの先にもまだある
			expect(data.hasMore).toBe(true);
		});

		it('L11: 取得総数が上限600件に達してもウィンドウを満たせなければ hasMore=false で確定する', async () => {
			// 全600件のうち未 hidden は最古の id=1..10 の10件だけ。
			// 取得幅を 60→120→240→480→600 と広げても表示分は10件に届かず、
			// 上限到達で再取得が止まり（無限ループしない）hasMore=false になる。
			const hidden = Array.from({ length: 590 }, (_, i) => ({
				user_id: 42,
				story_id: 11 + i
			}));
			const { db } = makePoolInviteMockDB({ stories: lp.fixture(600), hidden });
			const data = await lp.call(db, makeUser(), lp.path);
			expect(data.page).toBe(1);
			expect(data.stories.map((s) => s.id)).toEqual(
				Array.from({ length: 10 }, (_, i) => 10 - i)
			);
			expect(data.hasMore).toBe(false);
		});
	});
}

// ===== フロントページ差し込み =====

/** 通常ランキング用: 同時刻・points 降順でランク順 = id 昇順になるフィクスチャ。 */
function normalFixture(n: number, startId = 100) {
	const now = new Date().toISOString();
	return Array.from({ length: n }, (_, i) => ({
		id: startId + i,
		user_id: 1,
		points: 1000 - i,
		created_at: now
	}));
}

/** pool 用: 古い投稿・points=1 で通常ランキングの末尾に落ちるフィクスチャ。 */
function frontPoolFixture(n: number, startId = 900) {
	return Array.from({ length: n }, (_, i) => ({
		id: startId + i,
		user_id: 1,
		points: 1,
		created_at: '2020-01-01T00:00:00Z',
		in_pool: 1,
		pooled_at: isoAt(BASE, i + 1)
	}));
}

describe('フロント load の pool 差し込み', () => {
	it('F1: page=1 で末尾に最大3件追加され、通常分の順序は不変。hasMore は差し込み前（30件）で true', async () => {
		const mock = makePoolInviteMockDB({
			stories: [...normalFixture(35), ...frontPoolFixture(4)],
			votes: [
				{ user_id: 42, item_id: 100, item_type: 'story', vote_type: 'up' },
				{ user_id: 42, item_id: 901, item_type: 'story', vote_type: 'up' }
			],
			flags: [{ user_id: 42, item_id: 902, item_type: 'story' }]
		});
		const data = await callFrontLoad(mock.db, makeUser(), '/');
		const ids = data.stories.map((s) => s.id);
		expect(ids.length).toBe(33);
		// 通常分（先頭30件）はランク順そのまま
		expect(ids.slice(0, 30)).toEqual(Array.from({ length: 30 }, (_, i) => 100 + i));
		// 差し込み分は pool の中から最大3件・重複なし
		const inserted = ids.slice(30);
		expect(inserted.length).toBe(3);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of inserted) expect(id).toBeGreaterThanOrEqual(900);
		// hasMore は差し込み前の通常分30件で決まる
		expect(data.hasMore).toBe(true);
		// 差し込み分の votedIds / flaggedIds がマージされる
		expect(data.votedIds).toContain(100);
		expect(data.votedIds).toContain(901);
		expect(data.flaggedIds).toContain(902);
	});

	it('F2: page=2 では差し込みなし', async () => {
		const mock = makePoolInviteMockDB({
			stories: [...normalFixture(125), ...frontPoolFixture(3)]
		});
		const data = await callFrontLoad(mock.db, makeUser(), '/?p=2');
		const ids = data.stories.map((s) => s.id);
		expect(ids.length).toBe(30);
		// 2ページ目の通常分（ランク31〜60件目）だけ。pool id は混ざらない。
		// #195 以前はページ指定取得でランク61〜90件目になっており31〜60件目が欠落していた。
		expect(ids).toEqual(Array.from({ length: 30 }, (_, i) => 130 + i));
		for (const id of ids) expect(id).toBeLessThan(900);
	});

	it('F7: page=3 以降も欠落なく続き、最終ページで hasMore=false (#195)', async () => {
		const mock = makePoolInviteMockDB({
			stories: [...normalFixture(125), ...frontPoolFixture(3)]
		});
		const user = makeUser();
		const p3 = await callFrontLoad(mock.db, user, '/?p=3');
		// ランク61〜90件目
		expect(p3.stories.map((s) => s.id)).toEqual(Array.from({ length: 30 }, (_, i) => 160 + i));
		expect(p3.hasMore).toBe(true);
		const p5 = await callFrontLoad(mock.db, user, '/?p=5');
		// ランク121〜128件目（通常分残り5件 + ランク最下位の pool 分3件。通常分の一部として並ぶ）
		expect(p5.stories.map((s) => s.id)).toEqual([
			...Array.from({ length: 5 }, (_, i) => 220 + i),
			900,
			901,
			902
		]);
		expect(p5.hasMore).toBe(false);
	});

	it('F3: hidden の pool 投稿は差し込まれない', async () => {
		const pool = frontPoolFixture(3);
		const mock = makePoolInviteMockDB({
			stories: [...normalFixture(35), ...pool],
			hidden: pool.map((p) => ({ user_id: 42, story_id: p.id }))
		});
		const data = await callFrontLoad(mock.db, makeUser(), '/');
		const ids = data.stories.map((s) => s.id);
		expect(ids.length).toBe(30);
		for (const id of ids) expect(id).toBeLessThan(900);
	});

	it('F4: 未ログインでも通常分（最大60件）が減らず、末尾に pool が足される', async () => {
		const mock = makePoolInviteMockDB({
			stories: [...normalFixture(62), ...frontPoolFixture(3)]
		});
		const data = await callFrontLoad(mock.db, null, '/');
		const ids = data.stories.map((s) => s.id);
		expect(ids.length).toBe(63);
		expect(ids.slice(0, 60)).toEqual(Array.from({ length: 60 }, (_, i) => 100 + i));
		const inserted = ids.slice(60);
		expect(inserted.length).toBe(3);
		for (const id of inserted) expect(id).toBeGreaterThanOrEqual(900);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('F5: hidden が多い場合は top-up で通常分が埋まり、差し込み後も hasMore は通常分の総数で決まる (#195)', async () => {
		// #194 時点では取得60件から hidden 32件を除いた28件が表示分だった。
		// #195 の累積取得 + top-up では、hidden を除いた通常分（28件）に加えて
		// ランク下位の pool 分も通常分として取得され、ウィンドウは30件まで埋まる。
		// 差し込みは残りの pool 1件が末尾に足され、表示は31件。
		// hasMore は通常分の総数31件 > 30 で true（2ページ目に残り1件がある）。
		const normals = normalFixture(60);
		const hiddenIds = normals.slice(0, 32).map((s) => s.id);
		const mock = makePoolInviteMockDB({
			stories: [...normals, ...frontPoolFixture(3)],
			hidden: hiddenIds.map((id) => ({ user_id: 42, story_id: id }))
		});
		const data = await callFrontLoad(mock.db, makeUser(), '/');
		const ids = data.stories.map((s) => s.id);
		expect(ids.length).toBe(31);
		expect(ids.slice(0, 28)).toEqual(normals.slice(32).map((s) => s.id));
		for (const id of ids.slice(28)) expect(id).toBeGreaterThanOrEqual(900);
		expect(data.hasMore).toBe(true);
	});

	it('F6: pool が空なら通常分だけが返る', async () => {
		const mock = makePoolInviteMockDB({ stories: normalFixture(35) });
		const data = await callFrontLoad(mock.db, makeUser(), '/');
		expect(data.stories.map((s) => s.id)).toEqual(
			Array.from({ length: 30 }, (_, i) => 100 + i)
		);
		expect(data.hasMore).toBe(true);
	});
});
