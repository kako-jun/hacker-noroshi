/**
 * PWA 更新フロー（#184）の単体テスト。DOM / SW はモックし、fake timer で
 * cooldown・defer・fallback・二重起動防止・アンマウントを検証する。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DEFER_CHECK_INTERVAL_MS,
	FALLBACK_RELOAD_MS,
	MAX_DEFER_MS,
	OVERLAY_DELAY_MS,
	UPDATE_COOLDOWN_MS,
	createUpdateFlow,
	hasDraftText,
	isEditingElement,
	isUpdateCooldownActive,
	shouldContinueDeferring,
	type UpdateFlowDeps
} from '$lib/pwaUpdate';
import { label } from '$lib/i18n';

function setup(over: Partial<UpdateFlowDeps> = {}) {
	let last: number | null = null;
	let cc: (() => void) | null = null;
	const deps = {
		isBusy: vi.fn(() => false),
		now: vi.fn(() => Date.now()),
		getLastUpdatedAt: vi.fn(() => last),
		markUpdated: vi.fn(() => {
			last = Date.now();
		}),
		showOverlay: vi.fn(),
		hideOverlay: vi.fn(),
		requestSkipWaiting: vi.fn(),
		onControllerChange: vi.fn((cb: () => void) => {
			cc = cb;
		}),
		reload: vi.fn(),
		...over
	};
	return { deps, flow: createUpdateFlow(deps), fire: () => cc?.(), setLast: (v: number | null) => (last = v) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('pure guards', () => {
	it('cooldown: null / 期間内 / 期間外 / 未来時刻', () => {
		expect(isUpdateCooldownActive(null, 1000)).toBe(false);
		expect(isUpdateCooldownActive(1000, 1000 + UPDATE_COOLDOWN_MS - 1)).toBe(true);
		expect(isUpdateCooldownActive(1000, 1000 + UPDATE_COOLDOWN_MS)).toBe(false);
		expect(isUpdateCooldownActive(5000, 1000)).toBe(false);
	});
	it('isEditingElement', () => {
		expect(isEditingElement(null)).toBe(false);
		expect(isEditingElement({ tagName: 'TEXTAREA' } as Element)).toBe(true);
		expect(isEditingElement({ tagName: 'INPUT', type: 'text' } as unknown as Element)).toBe(true);
		expect(isEditingElement({ tagName: 'INPUT', type: 'submit' } as unknown as Element)).toBe(false);
		expect(isEditingElement({ tagName: 'INPUT', type: 'checkbox' } as unknown as Element)).toBe(false);
		expect(isEditingElement({ tagName: 'INPUT', type: 'hidden' } as unknown as Element)).toBe(false);
		expect(isEditingElement({ tagName: 'DIV', isContentEditable: true } as unknown as Element)).toBe(true);
		expect(isEditingElement({ tagName: 'DIV' } as Element)).toBe(false);
	});
	it('hasDraftText', () => {
		expect(hasDraftText([])).toBe(false);
		expect(hasDraftText(['', '  \n'])).toBe(false);
		expect(hasDraftText(['', 'x'])).toBe(true);
	});
	it('shouldContinueDeferring は最大 defer で打ち切る', () => {
		expect(shouldContinueDeferring(false, 0)).toBe(false);
		expect(shouldContinueDeferring(true, MAX_DEFER_MS - 1)).toBe(true);
		expect(shouldContinueDeferring(true, MAX_DEFER_MS)).toBe(false);
	});
	it('overlay 文言は ja/en 両方ある', () => {
		expect(label('pwa-update-restarting', 'ja')).toBe('新しいバージョンがあります。再起動します...');
		expect(label('pwa-update-restarting', 'en')).toBe('New version available. Restarting...');
	});
});

describe('update flow', () => {
	it('idle: overlay → SKIP_WAITING → controllerchange で reload（一度だけ）', () => {
		const { deps, flow, fire } = setup();
		expect(flow.start()).toBe(true);
		expect(deps.showOverlay).toHaveBeenCalledTimes(1);
		expect(deps.requestSkipWaiting).not.toHaveBeenCalled();
		vi.advanceTimersByTime(OVERLAY_DELAY_MS);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
		expect(deps.reload).not.toHaveBeenCalled();
		fire();
		expect(deps.reload).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(FALLBACK_RELOAD_MS * 2);
		expect(deps.reload).toHaveBeenCalledTimes(1);
	});

	it('controllerchange が来なければ fallback で reload', () => {
		const { deps, flow } = setup();
		flow.start();
		vi.advanceTimersByTime(OVERLAY_DELAY_MS + FALLBACK_RELOAD_MS - 1);
		expect(deps.reload).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(deps.reload).toHaveBeenCalledTimes(1);
	});

	it('cooldown 中は開始しない', () => {
		const { deps, flow, setLast } = setup();
		setLast(Date.now() - 1000);
		expect(flow.start()).toBe(false);
		expect(deps.markUpdated).not.toHaveBeenCalled();
		vi.advanceTimersByTime(10_000);
		expect(deps.reload).not.toHaveBeenCalled();
	});

	it('進行中の二重 start は無視（cooldown 経過後でも）', () => {
		const { deps, flow } = setup({ isBusy: vi.fn(() => true) });
		expect(flow.start()).toBe(true);
		vi.advanceTimersByTime(UPDATE_COOLDOWN_MS + 1000);
		expect(flow.start()).toBe(false);
		expect(deps.markUpdated).not.toHaveBeenCalled();
	});

	it('markUpdated は reload 直前（defer 中・overlay 中は記録されない）', () => {
		let busy = true;
		const { deps, flow, fire } = setup({ isBusy: vi.fn(() => busy) });
		flow.start();
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS * 2);
		expect(deps.markUpdated).not.toHaveBeenCalled();
		busy = false;
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS + OVERLAY_DELAY_MS);
		expect(deps.markUpdated).not.toHaveBeenCalled();
		fire();
		expect(deps.markUpdated).toHaveBeenCalledTimes(1);
		expect(deps.reload).toHaveBeenCalledTimes(1);
	});

	it('入力中は defer（overlay も reload も出ない）し、idle になってから進む', () => {
		let busy = true;
		const { deps, flow } = setup({ isBusy: vi.fn(() => busy) });
		flow.start();
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS * 3);
		expect(deps.showOverlay).not.toHaveBeenCalled();
		expect(deps.requestSkipWaiting).not.toHaveBeenCalled();
		busy = false;
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS);
		expect(deps.showOverlay).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(OVERLAY_DELAY_MS);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
	});

	it('overlay 後に再入力されたら overlay を隠して defer へ戻る（skipWaiting 前）', () => {
		let busy = false;
		const { deps, flow } = setup({ isBusy: vi.fn(() => busy) });
		flow.start();
		busy = true;
		vi.advanceTimersByTime(OVERLAY_DELAY_MS);
		expect(deps.hideOverlay).toHaveBeenCalled();
		expect(deps.requestSkipWaiting).not.toHaveBeenCalled();
		busy = false;
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
	});

	it('入力が続いても MAX_DEFER_MS で強制的に進む', () => {
		const { deps, flow } = setup({ isBusy: vi.fn(() => true) });
		flow.start();
		vi.advanceTimersByTime(MAX_DEFER_MS + OVERLAY_DELAY_MS + FALLBACK_RELOAD_MS + DEFER_CHECK_INTERVAL_MS);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
		expect(deps.reload).toHaveBeenCalledTimes(1);
	});

	it('controllerchange と fallback の二重経路でも defer の60秒上限が早まらず、reload は1回・skipWaiting 再送なし', () => {
		let busy = false;
		const { deps, flow, fire } = setup({ isBusy: vi.fn(() => busy) });
		flow.start();
		vi.advanceTimersByTime(OVERLAY_DELAY_MS);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
		// skipWaiting 後に入力が始まり、以降ずっと busy。controllerchange が先に来て、fallback も後から来る
		busy = true;
		fire();
		vi.advanceTimersByTime(FALLBACK_RELOAD_MS);
		fire();
		expect(deps.reload).not.toHaveBeenCalled();
		// 単一チェーンなので、skipWaiting 送信から MAX_DEFER_MS 経過するまで reload しない
		vi.advanceTimersByTime(MAX_DEFER_MS - FALLBACK_RELOAD_MS - 1);
		expect(deps.reload).not.toHaveBeenCalled();
		vi.advanceTimersByTime(DEFER_CHECK_INTERVAL_MS);
		expect(deps.reload).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(MAX_DEFER_MS);
		expect(deps.reload).toHaveBeenCalledTimes(1);
		expect(deps.requestSkipWaiting).toHaveBeenCalledTimes(1);
	});

	it('dispose 後はタイマーが何もしない（アンマウント）', () => {
		const { deps, flow } = setup();
		flow.start();
		flow.dispose();
		vi.advanceTimersByTime(60_000);
		expect(deps.requestSkipWaiting).not.toHaveBeenCalled();
		expect(deps.reload).not.toHaveBeenCalled();
		expect(flow.start()).toBe(false);
	});
});
