/**
 * Unit tests for 既存 story-list ページのページング修正 (Issue #195).
 *
 * 対象: src/routes/newest / src/routes/best の load。
 * どちらも getStories を使う代表として、2ページ目で31〜60件目が
 * 欠落しないことをページ境界で確認する。他の story-list ページも
 * 共通ヘルパー fetchListWindow（list-window.test.ts で検証）に委譲している。
 *
 * D1 モックは helpers/pool-invite-mock-db.ts（getStories newest/best 対応）。
 */
import { describe, it, expect } from 'vitest';
import type { StoryRow } from '../../src/lib/server/db';
import { makePoolInviteMockDB, isoAt } from './helpers/pool-invite-mock-db';

interface ListLoadData {
	stories: StoryRow[];
	page: number;
	votedIds: number[];
	flaggedIds: number[];
}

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

function makeUser(): LoadUser {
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
		is_admin: 0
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

async function callNewestLoad(db: D1Database, user: LoadUser, path: string) {
	const { load } = await import('../../src/routes/newest/+page.server');
	const event = buildLoadEvent(db, user, path) as unknown as Parameters<typeof load>[0];
	return (await load(event)) as unknown as ListLoadData;
}

async function callBestLoad(db: D1Database, user: LoadUser, path: string) {
	const { load } = await import('../../src/routes/best/+page.server');
	const event = buildLoadEvent(db, user, path) as unknown as Parameters<typeof load>[0];
	return (await load(event)) as unknown as ListLoadData;
}

const BASE = '2026-06-01T00:00:00Z';

/** id が大きいほど新しい（newest では id 降順に並ぶ）。 */
function newestFixture(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		created_at: isoAt(BASE, i + 1)
	}));
}

/** id が大きいほど points が高い（best では id 降順に並ぶ）。 */
function bestFixture(n: number) {
	return Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		user_id: 1,
		points: i + 1,
		created_at: isoAt(BASE, i + 1)
	}));
}

const descRange = (from: number, to: number) =>
	Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe('load /newest (#195)', () => {
	it('S1: ログイン時 p1=新しい30件、p2=31〜60件目、p3=61〜90件目、p4=残り5件', async () => {
		const { db } = makePoolInviteMockDB({ stories: newestFixture(95) });
		const user = makeUser();
		expect((await callNewestLoad(db, user, '/newest')).stories.map((s) => s.id)).toEqual(descRange(95, 66));
		expect((await callNewestLoad(db, user, '/newest?p=2')).stories.map((s) => s.id)).toEqual(descRange(65, 36));
		expect((await callNewestLoad(db, user, '/newest?p=3')).stories.map((s) => s.id)).toEqual(descRange(35, 6));
		expect((await callNewestLoad(db, user, '/newest?p=4')).stories.map((s) => s.id)).toEqual(descRange(5, 1));
	});

	it('S2: 未ログイン時は60件ブロックで欠落しない（p1=60件、p2=残り35件）', async () => {
		const { db } = makePoolInviteMockDB({ stories: newestFixture(95) });
		const p1 = await callNewestLoad(db, null, '/newest');
		expect(p1.stories.map((s) => s.id)).toEqual(descRange(95, 36));
		const p2 = await callNewestLoad(db, null, '/newest?p=2');
		expect(p2.stories.map((s) => s.id)).toEqual(descRange(35, 1));
	});

	it('S3: hidden は除外され、後続が繰り上がる（p1 に31件目以降が入る）', async () => {
		const stories = newestFixture(95);
		const hiddenIds = descRange(95, 86); // 新しい方から10件を hidden
		const { db } = makePoolInviteMockDB({
			stories,
			hidden: hiddenIds.map((id) => ({ user_id: 42, story_id: id }))
		});
		const data = await callNewestLoad(db, makeUser(), '/newest');
		expect(data.stories.map((s) => s.id)).toEqual(descRange(85, 56));
	});
});

describe('load /best (#195)', () => {
	it('S4: ログイン時 p2 で31〜60件目（points 降順）が欠落なく出る', async () => {
		const { db } = makePoolInviteMockDB({ stories: bestFixture(95) });
		const user = makeUser();
		expect((await callBestLoad(db, user, '/best')).stories.map((s) => s.id)).toEqual(descRange(95, 66));
		expect((await callBestLoad(db, user, '/best?p=2')).stories.map((s) => s.id)).toEqual(descRange(65, 36));
		expect((await callBestLoad(db, user, '/best?p=3')).stories.map((s) => s.id)).toEqual(descRange(35, 6));
	});
});
