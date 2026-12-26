/**
 * pool / invited (#194) のユニットテスト専用 D1 モック。
 *
 * 共有モック `mock-db.ts` の StoryRecord には in_pool / pooled_at / invited /
 * invited_at が無く、pool/invited 系の SQL（pooled_at 降順・RANDOM() 等）にも
 * 対応していないため、flag-vouch.test.ts / hide.test.ts と同じ流儀で
 * この機能専用の in-memory モックを切り出した（共有モックは変更しない）。
 *
 * 対応する SQL:
 *   - db.ts: getStoryById / getStories(rank・newest・best) / getPoolStories / getInvitedStories /
 *     getRandomPoolStories / getVotedStoryIds / getHiddenStoryIds / getFlaggedItemIds
 *   - /api/pool の条件付きトグル UPDATE（changes を返す）と /api/invite の UPDATE
 *
 * getRandomPoolStories の RANDOM() は再現しない（候補を保持順で返し LIMIT で切る）。
 * テスト側はランダム性そのものではなく、件数と集合の性質だけを主張すること。
 */

export interface PoolInviteStoryRecord {
	id: number;
	title: string;
	url: string | null;
	text: string | null;
	user_id: number;
	points: number;
	comment_count: number;
	type: string;
	dead: number;
	in_pool: number;
	pooled_at: string | null;
	invited: number;
	invited_at: string | null;
	created_at: string;
}

export interface VoteRecord {
	user_id: number;
	item_id: number;
	item_type: string;
	vote_type: string;
}

export interface HiddenRecord {
	user_id: number;
	story_id: number;
}

export interface FlagRecord {
	user_id: number;
	item_id: number;
	item_type: string;
}

export interface PoolInviteMockDBOpts {
	stories?: Partial<PoolInviteStoryRecord>[];
	votes?: VoteRecord[];
	hidden?: HiddenRecord[];
	flags?: FlagRecord[];
}

const STORY_DEFAULTS: Omit<PoolInviteStoryRecord, 'id' | 'user_id'> = {
	title: 'a story',
	url: null,
	text: null,
	points: 1,
	comment_count: 0,
	type: 'story',
	dead: 0,
	in_pool: 0,
	pooled_at: null,
	invited: 0,
	invited_at: null,
	created_at: '2026-01-01T00:00:00Z'
};

export function makePoolInviteMockDB(initial?: PoolInviteMockDBOpts) {
	const stories: PoolInviteStoryRecord[] = (initial?.stories ?? []).map(
		(s) => ({ ...STORY_DEFAULTS, ...s }) as PoolInviteStoryRecord
	);
	const votes: VoteRecord[] = [...(initial?.votes ?? [])];
	const hidden: HiddenRecord[] = [...(initial?.hidden ?? [])];
	const flags: FlagRecord[] = [...(initial?.flags ?? [])];

	function enrich(s: PoolInviteStoryRecord) {
		return {
			...s,
			username: 'mock_user',
			user_created_at: '2026-01-01T00:00:00Z',
			user_deleted: 0,
			flag_count: flags.filter((f) => f.item_id === s.id && f.item_type === 'story').length
		};
	}

	function deadFiltered(rows: PoolInviteStoryRecord[], sql: string): PoolInviteStoryRecord[] {
		return sql.includes('s.dead = 0') ? rows.filter((r) => r.dead === 0) : rows;
	}

	function exec(sql: string, params: unknown[]): { all: unknown[]; first: unknown; changes?: number } {
		const s = sql.replace(/\s+/g, ' ').trim();

		// getRandomPoolStories: ... WHERE s.in_pool = 1 [AND s.dead = 0]
		//   [AND s.id NOT IN (?, ...)] ORDER BY RANDOM() LIMIT ?
		if (/ORDER BY RANDOM\(\) LIMIT \?$/i.test(s)) {
			const notIn = /s\.id NOT IN \(([^)]*)\)/i.exec(s);
			const excludeCount = notIn ? (notIn[1].match(/\?/g) ?? []).length : 0;
			const excludeIds = params.slice(0, excludeCount) as number[];
			const limit = params[params.length - 1] as number;
			let rows = stories.filter((r) => r.in_pool === 1);
			rows = deadFiltered(rows, s);
			rows = rows.filter((r) => !excludeIds.includes(r.id));
			// hidden 除外サブクエリ（#194 M1）: NOT IN の直後に user_id のバインドが続く
			if (/s\.id NOT IN \(SELECT story_id FROM hidden WHERE user_id = \?\)/i.test(s)) {
				const hiddenUserId = params[excludeCount] as number;
				const hiddenIds = hidden
					.filter((h) => h.user_id === hiddenUserId)
					.map((h) => h.story_id);
				rows = rows.filter((r) => !hiddenIds.includes(r.id));
			}
			const out = rows.slice(0, limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getPoolStories: ... WHERE s.in_pool = 1 [AND s.dead = 0]
		//   ORDER BY s.pooled_at DESC, s.id DESC LIMIT ? OFFSET ?
		if (/s\.in_pool = 1/i.test(s) && /ORDER BY s\.pooled_at DESC, s\.id DESC LIMIT \? OFFSET \?$/i.test(s)) {
			const [limit, offset] = params as [number, number];
			let rows = stories.filter((r) => r.in_pool === 1);
			rows = deadFiltered(rows, s);
			rows = [...rows].sort((a, b) =>
				(a.pooled_at ?? '') < (b.pooled_at ?? '')
					? 1
					: (a.pooled_at ?? '') > (b.pooled_at ?? '')
						? -1
						: b.id - a.id
			);
			const out = rows.slice(offset, offset + limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getInvitedStories: ... WHERE s.invited = 1 [AND s.dead = 0]
		//   ORDER BY s.invited_at DESC, s.id DESC LIMIT ? OFFSET ?
		if (/s\.invited = 1/i.test(s) && /ORDER BY s\.invited_at DESC, s\.id DESC LIMIT \? OFFSET \?$/i.test(s)) {
			const [limit, offset] = params as [number, number];
			let rows = stories.filter((r) => r.invited === 1);
			rows = deadFiltered(rows, s);
			rows = [...rows].sort((a, b) =>
				(a.invited_at ?? '') < (b.invited_at ?? '')
					? 1
					: (a.invited_at ?? '') > (b.invited_at ?? '')
						? -1
						: b.id - a.id
			);
			const out = rows.slice(offset, offset + limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getStoryById: SELECT s.*, ... FROM stories s JOIN users u ... WHERE s.id = ?
		if (/FROM stories s JOIN users u ON s\.user_id = u\.id WHERE s\.id = \?$/i.test(s)) {
			const id = params[0] as number;
			const row = stories.find((x) => x.id === id);
			if (!row) return { all: [], first: null };
			const enriched = enrich(row);
			return { all: [enriched], first: enriched };
		}

		// getStories (rank): SELECT s.*, ... [WHERE s.dead = 0]
		//   ORDER BY s.created_at DESC LIMIT ? （fetchLimit のみ。並べ替えと slice は db.ts 側の JS）
		if (/^SELECT s\.\*,/i.test(s) && /ORDER BY s\.created_at DESC LIMIT \?$/i.test(s)) {
			const limit = params[params.length - 1] as number;
			let rows = deadFiltered([...stories], s);
			rows.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
			const out = rows.slice(0, limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getStories (newest): SELECT s.*, ... [WHERE s.type = ? AND s.dead = 0]
		//   ORDER BY s.created_at DESC LIMIT ? OFFSET ?（#195 の一覧テスト用に追加）
		if (/^SELECT s\.\*,/i.test(s) && /ORDER BY s\.created_at DESC LIMIT \? OFFSET \?$/i.test(s)) {
			const limit = params[params.length - 2] as number;
			const offset = params[params.length - 1] as number;
			let rows = deadFiltered([...stories], s);
			if (s.includes('s.type = ?')) {
				const type = params[0] as string;
				rows = rows.filter((r) => r.type === type);
			}
			rows.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
			const out = rows.slice(offset, offset + limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getStories (best): SELECT s.*, ... [WHERE s.dead = 0]
		//   ORDER BY s.points DESC, s.created_at DESC LIMIT ? OFFSET ?（#195 の一覧テスト用に追加）
		if (/^SELECT s\.\*,/i.test(s) && /ORDER BY s\.points DESC, s\.created_at DESC LIMIT \? OFFSET \?$/i.test(s)) {
			const limit = params[params.length - 2] as number;
			const offset = params[params.length - 1] as number;
			let rows = deadFiltered([...stories], s);
			rows.sort(
				(a, b) => b.points - a.points || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id)
			);
			const out = rows.slice(offset, offset + limit).map(enrich);
			return { all: out, first: out[0] ?? null };
		}

		// getVotedStoryIds: SELECT item_id FROM votes WHERE user_id = ?
		//   AND item_type = 'story' AND vote_type = 'up' AND item_id IN (?, ...)
		if (/^SELECT item_id FROM votes WHERE user_id = \?/i.test(s)) {
			const userId = params[0] as number;
			const ids = params.slice(1) as number[];
			const rows = votes
				.filter(
					(v) =>
						v.user_id === userId &&
						v.item_type === 'story' &&
						v.vote_type === 'up' &&
						ids.includes(v.item_id)
				)
				.map((v) => ({ item_id: v.item_id }));
			return { all: rows, first: rows[0] ?? null };
		}

		// getHiddenStoryIds: SELECT story_id FROM hidden WHERE user_id = ?
		if (/^SELECT story_id FROM hidden WHERE user_id = \?$/i.test(s)) {
			const userId = params[0] as number;
			const rows = hidden.filter((h) => h.user_id === userId).map((h) => ({ story_id: h.story_id }));
			return { all: rows, first: rows[0] ?? null };
		}

		// getFlaggedItemIds: SELECT item_id FROM flags WHERE user_id = ?
		//   AND item_type = ? AND item_id IN (?, ...)
		if (/^SELECT item_id FROM flags WHERE user_id = \?/i.test(s)) {
			const [userId, itemType, ...ids] = params as [number, string, ...number[]];
			const rows = flags
				.filter((f) => f.user_id === userId && f.item_type === itemType && ids.includes(f.item_id))
				.map((f) => ({ item_id: f.item_id }));
			return { all: rows, first: rows[0] ?? null };
		}

		// /api/pool トグル（条件付き UPDATE 1文・#194 S1）:
		//   UPDATE stories SET in_pool = CASE WHEN in_pool = 1 THEN 0 ELSE 1 END,
		//     pooled_at = CASE WHEN in_pool = 1 THEN NULL ELSE ? END
		//   WHERE id = ? AND (in_pool = 1 OR dead = 0)
		// CASE 内の in_pool は更新前の値で評価する。
		if (/^UPDATE stories SET in_pool = CASE WHEN in_pool = 1 THEN 0 ELSE 1 END/i.test(s)) {
			const [pooledAt, id] = params as [string, number];
			const row = stories.find((x) => x.id === id);
			if (!row || !(row.in_pool === 1 || row.dead === 0)) {
				return { all: [], first: null, changes: 0 };
			}
			if (row.in_pool === 1) {
				row.in_pool = 0;
				row.pooled_at = null;
			} else {
				row.in_pool = 1;
				row.pooled_at = pooledAt;
			}
			return { all: [], first: null, changes: 1 };
		}

		// /api/invite: UPDATE stories SET invited = 1, invited_at = ? WHERE id = ?
		if (/^UPDATE stories SET invited = 1, invited_at = \? WHERE id = \?$/i.test(s)) {
			const [invitedAt, id] = params as [string, number];
			const row = stories.find((x) => x.id === id);
			if (row) {
				row.invited = 1;
				row.invited_at = invitedAt;
			}
			return { all: [], first: null };
		}

		throw new Error(`Unhandled SQL in pool-invite mock: ${s}`);
	}

	type Stmt = {
		bind: (...params: unknown[]) => Stmt;
		first: <T>() => Promise<T | null>;
		all: <T>() => Promise<{ results: T[] }>;
		run: () => Promise<{ meta: { changes: number } }>;
	};

	function prepare(sql: string): Stmt {
		let bound: unknown[] = [];
		const stmt: Stmt = {
			bind(...p: unknown[]) {
				bound = p;
				return stmt;
			},
			async first<T>() {
				return exec(sql, bound).first as T | null;
			},
			async all<T>() {
				return { results: exec(sql, bound).all as T[] };
			},
			async run() {
				const r = exec(sql, bound);
				return { meta: { changes: r.changes ?? 0 } };
			}
		};
		return stmt;
	}

	async function batch(stmts: Stmt[]): Promise<void> {
		for (const st of stmts) await st.run();
	}

	return {
		db: { prepare, batch } as unknown as D1Database,
		stories,
		votes,
		hidden,
		flags
	};
}

/** 秒単位でずらした ISO 時刻フィクスチャ（降順ソートの同値回避用）。 */
export function isoAt(baseIso: string, plusSeconds: number): string {
	return new Date(new Date(baseIso).getTime() + plusSeconds * 1000)
		.toISOString()
		.replace(/\.\d{3}Z$/, 'Z');
}
