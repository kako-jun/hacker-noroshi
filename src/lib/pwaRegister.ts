// PWA 更新検知の実環境結線（ブラウザ専用）。ロジック本体は pwaUpdate.ts。
//
// SvelteKit は src/service-worker.ts を自動登録する。ここでは登録済みの registration を取得し、
// 起動時に update() → waiting 検知（既存 controller がある場合のみ＝初回インストールでは reload しない）
// → 更新フローを起動する。

import {
	SW_UPDATE_STORAGE_KEY,
	createUpdateFlow,
	hasDraftText,
	isEditingElement
} from './pwaUpdate'
import { label, type Locale } from './i18n'

const OVERLAY_ID = 'pwa-update-overlay'

function readLastUpdatedAt(): number | null {
	try {
		const raw = sessionStorage.getItem(SW_UPDATE_STORAGE_KEY)
		if (!raw) return null
		const n = Number(raw)
		return Number.isFinite(n) ? n : null
	} catch {
		return null
	}
}

function markUpdated(): void {
	try {
		sessionStorage.setItem(SW_UPDATE_STORAGE_KEY, String(Date.now()))
	} catch {
		// sessionStorage 不可（プライベートモード等）。進行中フラグだけで防ぐ
	}
}

function isBusy(): boolean {
	if (isEditingElement(document.activeElement)) return true
	const values = Array.from(document.querySelectorAll('textarea')).map((t) => t.value)
	return hasDraftText(values)
}

function showOverlay(message: string): void {
	if (document.getElementById(OVERLAY_ID)) return
	const overlay = document.createElement('div')
	overlay.id = OVERLAY_ID
	overlay.setAttribute('role', 'status')
	// DESIGN.md: フラット・pt 単位・影/角丸/アニメーション無し
	overlay.style.cssText =
		'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(255,255,255,0.8);' +
		'display:flex;align-items:center;justify-content:center;z-index:99999;'
	const box = document.createElement('div')
	box.style.cssText =
		'background:#f6f6ef;border:1pt solid #ff6600;color:#000000;' +
		'font-family:Verdana,Geneva,sans-serif;font-size:10pt;padding:12pt 18pt;text-align:center;'
	box.textContent = message
	overlay.appendChild(box)
	document.body.appendChild(overlay)
}

function hideOverlay(): void {
	document.getElementById(OVERLAY_ID)?.remove()
}

/**
 * 更新検知を開始する。返り値は解除関数（アンマウント時に呼ぶ）。
 * getLocale は overlay 表示時点の locale を返す（言語切替に追従）。
 */
export function startPwaUpdate(getLocale: () => Locale): () => void {
	if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {}

	const sw = navigator.serviceWorker
	let registration: ServiceWorkerRegistration | null = null

	const flow = createUpdateFlow({
		isBusy,
		now: () => Date.now(),
		getLastUpdatedAt: readLastUpdatedAt,
		markUpdated,
		showOverlay: () => showOverlay(label('pwa-update-restarting', getLocale())),
		hideOverlay,
		requestSkipWaiting: () => registration?.waiting?.postMessage({ type: 'SKIP_WAITING' }),
		onControllerChange: (cb) => sw.addEventListener('controllerchange', cb, { once: true }),
		reload: () => window.location.reload()
	})

	// 既存 controller が居る（＝更新）場合のみ反応する。初回インストールの claim では reload しない。
	const maybeApply = () => {
		if (sw.controller && registration?.waiting) flow.start()
	}

	const onUpdateFound = () => {
		const installing = registration?.installing
		installing?.addEventListener('statechange', () => {
			if (installing.state === 'installed') maybeApply()
		})
	}

	const onVisible = () => {
		if (document.visibilityState === 'visible') registration?.update().catch(() => {})
	}

	let cancelled = false
	sw.getRegistration()
		.then((reg) => reg ?? sw.ready)
		.then((reg) => {
			if (cancelled) return
			registration = reg
			reg.addEventListener('updatefound', onUpdateFound)
			maybeApply()
			reg.update().catch(() => {
				// offline 等は無視
			})
		})
		.catch(() => {})
	document.addEventListener('visibilitychange', onVisible)

	return () => {
		cancelled = true
		document.removeEventListener('visibilitychange', onVisible)
		registration?.removeEventListener('updatefound', onUpdateFound)
		flow.dispose()
	}
}
