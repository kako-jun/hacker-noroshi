// PWA 更新検知時の自動再起動フロー（純ロジック）。
//
// DOM / ServiceWorker / sessionStorage への依存はすべて UpdateFlowDeps として注入する
// （単体テストで fake timer + モックで検証するため）。実環境との結線は pwaRegister.ts。
//
// 共通UX（kako-jun/freeza#9）:
//   更新検知 → 入力中なら defer → overlay → SKIP_WAITING → controllerchange で reload
//   → 来なければ fallback reload。sessionStorage cooldown と進行中フラグで reload ループを防ぐ。

/** reload ループ防止のクールダウン（ミリ秒）。 */
export const UPDATE_COOLDOWN_MS = 10_000
/** 直近の更新適用時刻を保持する sessionStorage キー。 */
export const SW_UPDATE_STORAGE_KEY = 'noroshi-sw-update-time'
/** defer 判定のポーリング間隔（ミリ秒）。 */
export const DEFER_CHECK_INTERVAL_MS = 3_000
/** 入力中が続いても強制的に進める最大 defer 時間（ミリ秒）。 */
export const MAX_DEFER_MS = 60_000
/** overlay を見せてから SKIP_WAITING を送るまでの猶予（ミリ秒）。 */
export const OVERLAY_DELAY_MS = 1_500
/** controllerchange が来ない場合の fallback reload までの猶予（ミリ秒）。 */
export const FALLBACK_RELOAD_MS = 2_000

/** 直近のクールダウン期間内か。未来時刻（時計巻き戻し）は期間外とみなす（永久に更新できなくなるのを避ける）。 */
export function isUpdateCooldownActive(
	lastUpdatedAt: number | null,
	now: number,
	durationMs: number = UPDATE_COOLDOWN_MS
): boolean {
	if (lastUpdatedAt === null) return false
	const elapsed = now - lastUpdatedAt
	return elapsed >= 0 && elapsed < durationMs
}

/** テキスト編集中の要素か（input の checkbox 等のボタン系は除く）。 */
export function isEditingElement(el: Element | null): boolean {
	if (!el) return false
	if (el.tagName === 'TEXTAREA') return true
	if (el.tagName === 'INPUT') {
		const type = ((el as HTMLInputElement).type || 'text').toLowerCase()
		return !['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'file', 'range', 'color', 'hidden'].includes(type)
	}
	return (el as HTMLElement).isContentEditable === true
}

/** 未送信の下書き（コメント・投稿本文など textarea の中身）が残っているか。 */
export function hasDraftText(textareaValues: string[]): boolean {
	return textareaValues.some((v) => v.trim().length > 0)
}

/** defer を続けるべきか。最大 defer 時間に達したら強制的に進める。 */
export function shouldContinueDeferring(
	busy: boolean,
	deferredMs: number,
	maxDeferMs: number = MAX_DEFER_MS
): boolean {
	return busy && deferredMs < maxDeferMs
}

export interface UpdateFlowDeps {
	/** 入力中・下書きあり等で、今 reload すると危険か。 */
	isBusy(): boolean
	now(): number
	getLastUpdatedAt(): number | null
	markUpdated(): void
	showOverlay(): void
	hideOverlay(): void
	/** waiting の新 SW へ SKIP_WAITING を送る。 */
	requestSkipWaiting(): void
	/** controllerchange を一度だけ待つ。 */
	onControllerChange(cb: () => void): void
	reload(): void
}

export interface UpdateFlow {
	/** 更新フローを開始する。cooldown / 進行中ならすぐ false。 */
	start(): boolean
	/** アンマウント時などに残りタイマーを無効化する。 */
	dispose(): void
}

export function createUpdateFlow(deps: UpdateFlowDeps): UpdateFlow {
	let applying = false
	let disposed = false
	let reloaded = false
	let deferredMs = 0
	const timers = new Set<ReturnType<typeof setTimeout>>()

	const later = (fn: () => void, ms: number) => {
		const id = setTimeout(() => {
			timers.delete(id)
			if (!disposed) fn()
		}, ms)
		timers.add(id)
	}

	const busy = () => shouldContinueDeferring(deps.isBusy(), deferredMs)

	const deferAgain = (retry: () => void) => {
		deps.hideOverlay()
		deferredMs += DEFER_CHECK_INTERVAL_MS
		later(retry, DEFER_CHECK_INTERVAL_MS)
	}

	const reloadOnce = () => {
		if (reloaded) return
		reloaded = true
		// reload 実行直前に記録する（defer 中にタブを閉じた場合に「更新した」記録だけ残らないように）
		deps.markUpdated()
		deps.reload()
	}

	// reload 待ちの defer は単一チェーン。controllerchange 経由と fallback タイマー経由が並走しても、
	// 再試行タイマーは同時に1本だけにして deferredMs の二重加算（60秒上限の短縮）を防ぐ。
	let reloadRetryPending = false

	const attemptReload = () => {
		if (reloaded || reloadRetryPending) return
		if (busy()) {
			deps.hideOverlay()
			deferredMs += DEFER_CHECK_INTERVAL_MS
			reloadRetryPending = true
			later(() => {
				reloadRetryPending = false
				attemptReload()
			}, DEFER_CHECK_INTERVAL_MS)
			return
		}
		deps.showOverlay()
		reloadOnce()
	}

	const triggerSkipWaiting = () => {
		if (busy()) {
			deferAgain(triggerSkipWaiting)
			return
		}
		deps.showOverlay()
		deps.onControllerChange(() => {
			if (!disposed) attemptReload()
		})
		deps.requestSkipWaiting()
		later(attemptReload, FALLBACK_RELOAD_MS)
	}

	const waitForIdle = () => {
		if (busy()) {
			deferredMs += DEFER_CHECK_INTERVAL_MS
			later(waitForIdle, DEFER_CHECK_INTERVAL_MS)
			return
		}
		deps.showOverlay()
		later(triggerSkipWaiting, OVERLAY_DELAY_MS)
	}

	return {
		start() {
			if (disposed || applying) return false
			if (isUpdateCooldownActive(deps.getLastUpdatedAt(), deps.now())) return false
			applying = true
			// 待機中の再検知による二重起動は applying フラグで防ぐ（cooldown 記録は reload 直前）
			deferredMs = 0
			waitForIdle()
			return true
		},
		dispose() {
			disposed = true
			for (const id of timers) clearTimeout(id)
			timers.clear()
			deps.hideOverlay()
		}
	}
}
