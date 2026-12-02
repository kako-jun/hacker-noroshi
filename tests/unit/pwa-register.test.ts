/**
 * startPwaUpdate（実環境結線, #184）のテスト。node 環境なので
 * navigator.serviceWorker / document / window / sessionStorage を最小の fake で差し替える。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPwaUpdate } from '$lib/pwaRegister';
import { FALLBACK_RELOAD_MS, OVERLAY_DELAY_MS, SW_UPDATE_STORAGE_KEY, UPDATE_COOLDOWN_MS } from '$lib/pwaUpdate';

type Listener = (...a: unknown[]) => void;

function emitter() {
	const m = new Map<string, Set<Listener>>();
	return {
		addEventListener: (t: string, cb: Listener) => {
			if (!m.has(t)) m.set(t, new Set());
			m.get(t)!.add(cb);
		},
		removeEventListener: (t: string, cb: Listener) => m.get(t)?.delete(cb),
		emit: (t: string) => m.get(t)?.forEach((cb) => cb()),
		count: (t: string) => m.get(t)?.size ?? 0
	};
}

function setupEnv(opts: { controller: boolean; waiting: boolean }) {
	const regEm = emitter();
	const swEm = emitter();
	const docEm = emitter();
	const postMessage = vi.fn();
	const registration = {
		...regEm,
		waiting: opts.waiting ? { postMessage } : null,
		installing: null as null | (ReturnType<typeof emitter> & { state: string }),
		update: vi.fn(() => Promise.resolve())
	};
	const serviceWorker = {
		...swEm,
		controller: opts.controller ? {} : null,
		getRegistration: vi.fn(() => Promise.resolve(registration)),
		ready: Promise.resolve(registration)
	};
	const store = new Map<string, string>();
	const overlays: { id: string; remove(): void; className: string; children: { className: string; textContent: string }[] }[] = [];
	const doc = {
		...docEm,
		visibilityState: 'visible',
		activeElement: null as unknown,
		textareas: [] as { value: string }[],
		createElement: () => {
			const el = { id: '', remove() { const i = overlays.indexOf(this as never); if (i >= 0) overlays.splice(i, 1); }, className: '', textContent: '', children: [] as unknown[], setAttribute: vi.fn(), appendChild(c: unknown) { this.children.push(c); } };
			return el;
		},
		getElementById: (id: string) => overlays.find((o) => o.id === id) ?? null,
		body: { appendChild: (o: never) => overlays.push(o) },
		querySelectorAll: () => doc.textareas
	};
	const reload = vi.fn();
	vi.stubGlobal('navigator', { serviceWorker });
	vi.stubGlobal('document', doc);
	vi.stubGlobal('window', { location: { reload } });
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => store.set(k, v)
	});
	return { registration, regEm, swEm, doc, docEm, store, overlays, reload, postMessage, serviceWorker };
}

const flush = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('startPwaUpdate', () => {
	it('serviceWorker 非対応なら何もしない', () => {
		vi.stubGlobal('navigator', {});
		expect(() => startPwaUpdate(() => 'ja')())
			.not.toThrow();
	});

	it('初回インストール（controller なし）では reload しない', async () => {
		const env = setupEnv({ controller: false, waiting: true });
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		vi.advanceTimersByTime(60_000);
		expect(env.overlays).toHaveLength(0);
		expect(env.reload).not.toHaveBeenCalled();
		expect(env.registration.update).toHaveBeenCalled();
		stop();
	});

	it('起動時に waiting + controller があれば overlay → SKIP_WAITING → reload', async () => {
		const env = setupEnv({ controller: true, waiting: true });
		const stop = startPwaUpdate(() => 'en');
		await flush();
		expect(env.overlays).toHaveLength(1);
		expect(env.overlays[0].className).toBe('pwa-update-overlay');
		expect(env.overlays[0].children[0].className).toBe('pwa-update-box');
		expect(env.overlays[0].children[0].textContent).toBe('New version available. Restarting...');
		vi.advanceTimersByTime(OVERLAY_DELAY_MS);
		expect(env.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
		env.swEm.emit('controllerchange');
		expect(env.reload).toHaveBeenCalledTimes(1);
		expect(Number(env.store.get(SW_UPDATE_STORAGE_KEY))).toBeGreaterThan(0);
		stop();
	});

	it('updatefound → installed で更新フローが始まる', async () => {
		const env = setupEnv({ controller: true, waiting: false });
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		expect(env.regEm.count('updatefound')).toBe(1);
		expect(env.overlays).toHaveLength(0);
		const installing = Object.assign(emitter(), { state: 'installing' });
		env.registration.installing = installing;
		env.registration.waiting = { postMessage: env.postMessage };
		env.regEm.emit('updatefound');
		installing.state = 'installed';
		installing.emit('statechange');
		expect(env.overlays).toHaveLength(1);
		stop();
		expect(env.regEm.count('updatefound')).toBe(0);
	});

	it('textarea に下書きがある間は defer し、消えたら進む', async () => {
		const env = setupEnv({ controller: true, waiting: true });
		env.doc.textareas = [{ value: 'draft' }];
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		vi.advanceTimersByTime(9_000);
		expect(env.overlays).toHaveLength(0);
		env.doc.textareas = [{ value: '  ' }];
		vi.advanceTimersByTime(3_000);
		expect(env.overlays).toHaveLength(1);
		stop();
	});

	it('入力欄にフォーカス中は defer する', async () => {
		const env = setupEnv({ controller: true, waiting: true });
		env.doc.activeElement = { tagName: 'INPUT', type: 'text' };
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		vi.advanceTimersByTime(6_000);
		expect(env.overlays).toHaveLength(0);
		stop();
	});

	it('cooldown で見送った更新を visibilitychange で再判定して拾う', async () => {
		const env = setupEnv({ controller: true, waiting: true });
		env.store.set(SW_UPDATE_STORAGE_KEY, String(Date.now()));
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		expect(env.overlays).toHaveLength(0);
		vi.advanceTimersByTime(UPDATE_COOLDOWN_MS + 1);
		env.docEm.emit('visibilitychange');
		expect(env.registration.update.mock.calls.length).toBeGreaterThanOrEqual(2);
		expect(env.overlays).toHaveLength(1);
		vi.advanceTimersByTime(OVERLAY_DELAY_MS + FALLBACK_RELOAD_MS);
		expect(env.reload).toHaveBeenCalledTimes(1);
		stop();
	});

	it('hidden 時の visibilitychange は何もしない / 解除後はリスナーが無い', async () => {
		const env = setupEnv({ controller: true, waiting: false });
		const stop = startPwaUpdate(() => 'ja');
		await flush();
		const n = env.registration.update.mock.calls.length;
		env.doc.visibilityState = 'hidden';
		env.docEm.emit('visibilitychange');
		expect(env.registration.update.mock.calls.length).toBe(n);
		stop();
		expect(env.docEm.count('visibilitychange')).toBe(0);
	});
});
