/**
 * Unit tests for pool / invited の API (Issue #194).
 *
 * 対象: POST /api/pool（トグル）と POST /api/invite（一方向・冪等）。
 * D1 モックは helpers/pool-invite-mock-db.ts（flag-vouch.test.ts の
 * ハンドラ直接呼び出しパターンを踏襲）。
 *
 * 仕様メモ（現行コードが正）:
 *   - dead な story は pool 入り / 新規 invite は 400。ただし pool 解除と
 *     招待済みへの再 invite は dead でも成功する。
 *   - 権限チェック（401/403）は itemId 検証より先。
 */
import { describe, it, expect } from 'vitest';
import { makePoolInviteMockDB, isoAt } from './helpers/pool-invite-mock-db';

type User = { id: number; username: string; is_admin: number } | null;

const ADMIN: User = { id: 1, username: 'admin', is_admin: 1 };
const MEMBER: User = { id: 2, username: 'member', is_admin: 0 };
const BASE = '2026-06-01T00:00:00Z';

function buildEvent(route: string, db: D1Database, user: User, rawBody: string) {
	const request = new Request(`http://localhost${route}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: rawBody
	});
	return {
		request,
		platform: { env: { DB: db } },
		locals: { user },
		params: {},
		url: new URL(`http://localhost${route}`),
		route: { id: route },
		fetch: globalThis.fetch,
		cookies: {} as never,
		getClientAddress: () => '127.0.0.1',
		setHeaders: () => {},
		isDataRequest: false,
		isSubRequest: false
	};
}

async function callPostPool(db: D1Database, user: User, body: unknown, raw = false) {
	const { POST } = await import('../../src/routes/api/pool/+server');
	const rawBody = raw ? (body as string) : JSON.stringify(body);
	const event = buildEvent('/api/pool', db, user, rawBody) as unknown as Parameters<typeof POST>[0];
	const res = await POST(event);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function callPostInvite(db: D1Database, user: User, body: unknown, raw = false) {
	const { POST } = await import('../../src/routes/api/invite/+server');
	const rawBody = raw ? (body as string) : JSON.stringify(body);
	const event = buildEvent('/api/invite', db, user, rawBody) as unknown as Parameters<typeof POST>[0];
	const res = await POST(event);
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('POST /api/pool', () => {
	it('A1: 未認証なら 401 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostPool(mock.db, null, { itemId: 10 });
		expect(r.status).toBe(401);
		expect(mock.stories[0].in_pool).toBe(0);
		expect(mock.stories[0].pooled_at).toBeNull();
	});

	it('A2: 非管理者なら 403 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostPool(mock.db, MEMBER, { itemId: 10 });
		expect(r.status).toBe(403);
		expect(mock.stories[0].in_pool).toBe(0);
	});

	it('A3: 権限チェックが itemId 不正より優先される（401/403）', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		expect((await callPostPool(db, null, { itemId: 'x' })).status).toBe(401);
		expect((await callPostPool(db, MEMBER, { itemId: 'x' })).status).toBe(403);
		// 不正 JSON でも未認証なら 401（ボディ解析より認証が先）
		expect((await callPostPool(db, null, '{oops', true)).status).toBe(401);
	});

	it('A4: 管理者が in_pool=0 を pool 入りさせると 200 {pooled:true}・pooled_at が設定される', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostPool(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(r.body).toMatchObject({ pooled: true });
		expect(mock.stories[0].in_pool).toBe(1);
		expect(typeof mock.stories[0].pooled_at).toBe('string');
		expect(mock.stories[0].pooled_at).not.toBe('');
	});

	it('A5: トグル — in_pool=1 を再 POST すると 200 {pooled:false}・pooled_at が NULL にクリアされる', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, in_pool: 1, pooled_at: isoAt(BASE, 5) }]
		});
		const r = await callPostPool(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(r.body).toMatchObject({ pooled: false });
		expect(mock.stories[0].in_pool).toBe(0);
		expect(mock.stories[0].pooled_at).toBeNull();
	});

	it('A6: in_pool=0 の dead は 400 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9, dead: 1 }] });
		const r = await callPostPool(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(400);
		expect(mock.stories[0].in_pool).toBe(0);
	});

	it('A7: in_pool=1 の dead は解除成功 200 {pooled:false}', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, dead: 1, in_pool: 1, pooled_at: isoAt(BASE, 5) }]
		});
		const r = await callPostPool(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(r.body).toMatchObject({ pooled: false });
		expect(mock.stories[0].in_pool).toBe(0);
		expect(mock.stories[0].pooled_at).toBeNull();
	});

	it('A8: 存在しない id は 404', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		expect((await callPostPool(db, ADMIN, { itemId: 999 })).status).toBe(404);
	});

	it('A9: itemId 異常（欠落・文字列・真偽値・小数・0・負数）は 400', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		for (const body of [
			{},
			{ itemId: '5' },
			{ itemId: true },
			{ itemId: 1.5 },
			{ itemId: 0 },
			{ itemId: -3 },
			{ itemId: null }
		]) {
			const r = await callPostPool(db, ADMIN, body);
			expect(r.status, `body=${JSON.stringify(body)}`).toBe(400);
		}
	});

	it('A10: 不正 JSON ボディは 400', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		expect((await callPostPool(db, ADMIN, '{not json', true)).status).toBe(400);
		expect((await callPostPool(db, ADMIN, '', true)).status).toBe(400);
	});

	it('A11: pool 操作は invited 側に干渉しない', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, invited: 1, invited_at: isoAt(BASE, 7) }]
		});
		await callPostPool(mock.db, ADMIN, { itemId: 10 });
		expect(mock.stories[0].in_pool).toBe(1);
		expect(mock.stories[0].invited).toBe(1);
		expect(mock.stories[0].invited_at).toBe(isoAt(BASE, 7));
	});
});

describe('POST /api/invite', () => {
	it('B1: 未認証なら 401 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostInvite(mock.db, null, { itemId: 10 });
		expect(r.status).toBe(401);
		expect(mock.stories[0].invited).toBe(0);
	});

	it('B2: 非管理者なら 403 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostInvite(mock.db, MEMBER, { itemId: 10 });
		expect(r.status).toBe(403);
		expect(mock.stories[0].invited).toBe(0);
	});

	it('B3: 権限チェックが itemId 不正より優先される（401/403）', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		expect((await callPostInvite(db, null, { itemId: 'x' })).status).toBe(401);
		expect((await callPostInvite(db, MEMBER, { itemId: 'x' })).status).toBe(403);
	});

	it('B4: 管理者が invited=0 を招待すると 200 {invited:true}・invited_at が設定される', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		const r = await callPostInvite(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(r.body).toMatchObject({ invited: true });
		expect(mock.stories[0].invited).toBe(1);
		expect(typeof mock.stories[0].invited_at).toBe('string');
		expect(mock.stories[0].invited_at).not.toBe('');
	});

	it('B5: 冪等 — invited=1 に再 POST しても 200 で invited_at は不変', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, invited: 1, invited_at: isoAt(BASE, 7) }]
		});
		const r = await callPostInvite(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(r.body).toMatchObject({ invited: true });
		expect(mock.stories[0].invited_at).toBe(isoAt(BASE, 7));
	});

	it('B6: dead 化した invited=1 でも冪等成功 200・invited_at 不変', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, dead: 1, invited: 1, invited_at: isoAt(BASE, 7) }]
		});
		const r = await callPostInvite(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(200);
		expect(mock.stories[0].invited_at).toBe(isoAt(BASE, 7));
	});

	it('B7: dead かつ invited=0 は 400 で DB は不変', async () => {
		const mock = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9, dead: 1 }] });
		const r = await callPostInvite(mock.db, ADMIN, { itemId: 10 });
		expect(r.status).toBe(400);
		expect(mock.stories[0].invited).toBe(0);
		expect(mock.stories[0].invited_at).toBeNull();
	});

	it('B8: 存在しない id は 404 / itemId 異常・不正 JSON は 400', async () => {
		const { db } = makePoolInviteMockDB({ stories: [{ id: 10, user_id: 9 }] });
		expect((await callPostInvite(db, ADMIN, { itemId: 999 })).status).toBe(404);
		for (const body of [{}, { itemId: '5' }, { itemId: false }, { itemId: 2.5 }, { itemId: 0 }, { itemId: -1 }]) {
			const r = await callPostInvite(db, ADMIN, body);
			expect(r.status, `body=${JSON.stringify(body)}`).toBe(400);
		}
		expect((await callPostInvite(db, ADMIN, '{broken', true)).status).toBe(400);
	});

	it('B9: invite 操作は pool 側に干渉しない', async () => {
		const mock = makePoolInviteMockDB({
			stories: [{ id: 10, user_id: 9, in_pool: 1, pooled_at: isoAt(BASE, 3) }]
		});
		await callPostInvite(mock.db, ADMIN, { itemId: 10 });
		expect(mock.stories[0].invited).toBe(1);
		expect(mock.stories[0].in_pool).toBe(1);
		expect(mock.stories[0].pooled_at).toBe(isoAt(BASE, 3));
	});
});
