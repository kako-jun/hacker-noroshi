/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// 更新検知専用の Service Worker。キャッシュ・オフライン対応・fetch 介入は一切しない
// （SSR + D1 のサイトで古い HTML を返す事故を避けるため）。
// ビルドごとに `version` が埋め込まれてバイト列が変わるので、ブラウザが新 SW を検知する。
// 新 SW は waiting で待機し、クライアント（lib/pwaRegister.ts）が入力中でない時に
// SKIP_WAITING を送って有効化 → controllerchange でページが reload される。
import { version } from '$service-worker'

const sw = self as unknown as ServiceWorkerGlobalScope

// 意図的に install では skipWaiting しない（defer 制御のため）。
// version は minify で消えないよう GET_VERSION の応答で実際に使う。呼ぶ側は無いが、これが
// ビルド毎に SW のバイト列を変えて新 SW を検知させる本体なので削除しないこと。

sw.addEventListener('activate', (event) => {
	event.waitUntil(sw.clients.claim())
})

sw.addEventListener('message', (event) => {
	const type = event.data && event.data.type
	if (type === 'SKIP_WAITING') void sw.skipWaiting()
	else if (type === 'GET_VERSION') event.source?.postMessage({ type: 'VERSION', version })
})
