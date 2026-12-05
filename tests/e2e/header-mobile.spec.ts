import { expect, test } from '@playwright/test';
import { signupNewUser } from './helpers';

/**
 * スマホ幅でヘッダが1行に収まることの回帰ガード（2026-12-06、kako の指摘）。
 * 以前は @media (max-width: 750px) で nav が2行目に落ち、ヘッダが縦に伸びていた。
 * 項目は減らさず、文字・間隔を詰め＋表示専用ラベル（ページ名/カルマ）の省略と
 * ユーザー名の ellipsis で1行に収める。ここでは実測で:
 * - ヘッダ高さが1行分（26px 以下。2行になると 34px 以上になる）
 * - ページの横はみ出しが無い
 * - nav 末尾と右ブロックが重ならない
 * を 390px / 360px × UI 言語 en/ja で担保する。
 *
 * 既知の残存ケース: ログイン時・最長（15字）ユーザー名では、nav と右ブロックが
 * 日本語 UI・390px で約9px、英語 UI・360px で約10px、日本語 UI・360px で約39px
 * 重なる（サンドボックスフォント計測）。解消にはサイト名を省略する等の構造判断が
 * 要るため別途 kako の判断待ち（DESIGN.md のヘッダ段落参照）。この spec の
 * ログインケースは通常の長さのユーザー名で 390px を担保する。
 */

const WIDTHS = [390, 360] as const;

async function expectSingleLineHeader(page: import('@playwright/test').Page) {
	const header = page.locator('.hn-header');
	const box = await header.boundingBox();
	expect(box).not.toBeNull();
	expect(box!.height).toBeLessThanOrEqual(26);

	const overflow = await page.evaluate(() => {
		return document.documentElement.scrollWidth - window.innerWidth;
	});
	expect(overflow).toBeLessThanOrEqual(0);

	const overlap = await page.evaluate(() => {
		const links = document.querySelectorAll('.hn-header-nav a');
		const last = links[links.length - 1];
		const right = document.querySelector('.hn-header-right');
		if (!last || !right) return 1;
		return last.getBoundingClientRect().right - right.getBoundingClientRect().left;
	});
	expect(overlap).toBeLessThanOrEqual(0);
}

test.describe('スマホ幅ヘッダの1行化', () => {
	for (const width of WIDTHS) {
		test(`未ログイン・英語 UI・${width}px で1行に収まる`, async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/');
			await expectSingleLineHeader(page);
		});

		test(`未ログイン・日本語 UI・${width}px で1行に収まる`, async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width, height: 844 },
				locale: 'ja-JP'
			});
			await context.addCookies([
				{
					name: 'noroshi-settings',
					value: encodeURIComponent(
						JSON.stringify({ ui: 'ja', assist: false, assistLang: 'ja' })
					),
					url: 'http://localhost:5173'
				}
			]);
			const page = await context.newPage();
			await page.goto('/');
			await expectSingleLineHeader(page);
			await context.close();
		});
	}

	test('ログイン時・英語 UI・390px で1行に収まる', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signupNewUser(page);
		await page.goto('/');
		await expectSingleLineHeader(page);
		// 1行化の内訳（カルマ省略・ユーザー名 ellipsis）自体も直接担保する。
		await expect(page.locator('.hn-header-karma')).toBeHidden();
		const ellipsis = await page
			.locator('.hn-header-user')
			.evaluate((el) => getComputedStyle(el).textOverflow);
		expect(ellipsis).toBe('ellipsis');
	});
});
