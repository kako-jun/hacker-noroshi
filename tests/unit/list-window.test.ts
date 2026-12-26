/**
 * Unit tests for 一覧ページ共通ページング fetchListWindow (Issue #195).
 *
 * 取得関数は offset = (page - 1) * limit でページ単位に取得する前提を
 * フェイクで再現し、累積取得 + フィルタ + ウィンドウ slice によって
 * 31〜60件目が欠落しないことをページ境界で確認する。
 */
import { describe, it, expect } from 'vitest';
import { fetchListWindow, sanitizeListPage, LIST_MAX_FETCH } from '../../src/lib/server/list-window';

interface Item {
	id: number;
}

/** DB 取得関数の再現: 全件リストから offset=(page-1)*limit で limit 件返す。 */
function makeFetcher(all: Item[]) {
	const calls: { page: number; limit: number }[] = [];
	const fetchPage = async (page: number, limit: number) => {
		calls.push({ page, limit });
		const offset = (page - 1) * limit;
		return all.slice(offset, offset + limit);
	};
	return { fetchPage, calls };
}

const items = (n: number): Item[] => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
const ids = (list: Item[]) => list.map((x) => x.id);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('fetchListWindow', () => {
	it('W1: 95件で p1=1〜30、p2=31〜60、p3=61〜90、p4=91〜95（欠落なし）', async () => {
		const { fetchPage } = makeFetcher(items(95));
		expect(ids((await fetchListWindow(fetchPage, 1)).items)).toEqual(range(1, 30));
		expect(ids((await fetchListWindow(fetchPage, 2)).items)).toEqual(range(31, 60));
		expect(ids((await fetchListWindow(fetchPage, 3)).items)).toEqual(range(61, 90));
		const p4 = await fetchListWindow(fetchPage, 4);
		expect(ids(p4.items)).toEqual(range(91, 95));
		expect(p4.hasMore).toBe(false);
	});

	it('W2: hasMore はちょうど境界で正しい（60件なら p2 で false、61件なら true）', async () => {
		const f60 = makeFetcher(items(60));
		expect((await fetchListWindow(f60.fetchPage, 1)).hasMore).toBe(true);
		expect((await fetchListWindow(f60.fetchPage, 2)).hasMore).toBe(false);
		const f61 = makeFetcher(items(61));
		expect((await fetchListWindow(f61.fetchPage, 2)).hasMore).toBe(true);
	});

	it('W3: 常に page=1 で累積取得する（ページ指定取得をしない）', async () => {
		const { fetchPage, calls } = makeFetcher(items(200));
		await fetchListWindow(fetchPage, 3);
		expect(calls.length).toBeGreaterThan(0);
		for (const c of calls) expect(c.page).toBe(1);
	});

	it('W4: フィルタで先頭が欠けてもウィンドウはフィルタ後の順序で埋まる', async () => {
		const { fetchPage } = makeFetcher(items(100));
		const hidden = new Set(range(1, 40));
		const p1 = await fetchListWindow(fetchPage, 1, (x) => !hidden.has(x.id));
		expect(ids(p1.items)).toEqual(range(41, 70));
		const p2 = await fetchListWindow(fetchPage, 2, (x) => !hidden.has(x.id));
		expect(ids(p2.items)).toEqual(range(71, 100));
		expect(p2.hasMore).toBe(false);
	});

	it('W5: 初期取得幅の大半がフィルタで消える場合は top-up で広げて満たす', async () => {
		const { fetchPage, calls } = makeFetcher(items(200));
		const hidden = new Set(range(1, 50));
		const p1 = await fetchListWindow(fetchPage, 1, (x) => !hidden.has(x.id));
		expect(ids(p1.items)).toEqual(range(51, 80));
		expect(calls.length).toBeGreaterThan(1);
	});

	it('W6: 総取得上限に達しても満たせなければ hasMore=false で確定し、limit は上限を超えない', async () => {
		const { fetchPage, calls } = makeFetcher(items(2000));
		const hidden = new Set(range(1, 700));
		const p1 = await fetchListWindow(fetchPage, 1, (x) => !hidden.has(x.id));
		expect(p1.items).toEqual([]);
		expect(p1.hasMore).toBe(false);
		for (const c of calls) expect(c.limit).toBeLessThanOrEqual(LIST_MAX_FETCH);
	});

	it('W7: 空リストでは空ウィンドウ・hasMore=false', async () => {
		const { fetchPage } = makeFetcher([]);
		const win = await fetchListWindow(fetchPage, 1);
		expect(win.items).toEqual([]);
		expect(win.hasMore).toBe(false);
	});
});

describe('sanitizeListPage', () => {
	it('W8: NaN・0・負数は 1、上限は 100', () => {
		expect(sanitizeListPage(null)).toBe(1);
		expect(sanitizeListPage('abc')).toBe(1);
		expect(sanitizeListPage('0')).toBe(1);
		expect(sanitizeListPage('-3')).toBe(1);
		expect(sanitizeListPage('2')).toBe(2);
		expect(sanitizeListPage('101')).toBe(100);
	});
});
