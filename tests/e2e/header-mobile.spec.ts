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
 * ログイン時・最長（15字）ユーザー名では、それでも nav と右ブロックが重なった
 * （日本語 UI・390px で約9px、英語 UI・360px で約10px、日本語 UI・360px で約39px、
 * サンドボックスフォント計測）。kako の決定（2026-12-06）により、ログイン時に
 * 限りサイト名テキストを省略して1行を守る（アイコンは残す。未ログイン時は
 * サイト名を表示したまま）。省略の範囲は、401px で一段戻る影響で重なりが
 * 日本語 UI で 460px まで続く実測に基づき ≤480px とした。その全組合せも
 * ここで担保する。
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

	// 最長（15字）ユーザー名でログインし、≤480px でサイト名テキストが省略され
	// （アイコンは残る）1行に収まることを担保する。
	// Math.random().toString(36) は短く返ることがあるため、生成後に埋めて
	// 切り詰め、必ず15字になることを保証する。
	function longestUsername(): string {
		const raw =
			'u' +
			Math.random().toString(36).slice(2) +
			Math.random().toString(36).slice(2) +
			'zzzzzzzzzzzzzz';
		const username = raw.slice(0, 15);
		expect(username).toHaveLength(15);
		return username;
	}

	async function expectSiteNameOmitted(
		page: import('@playwright/test').Page,
		username: string
	) {
		await expectSingleLineHeader(page);
		// サイト名テキストは消え、アイコン（ロゴ）は残る。
		await expect(page.locator('.hn-header-site-name')).toBeHidden();
		await expect(page.locator('.hn-header-logo')).toBeVisible();
		// 消えるのはサイト名テキストだけ: ユーザー名・言語切替・ログアウトは残る。
		const userLink = page.locator('.hn-header-user');
		await expect(userLink).toBeVisible();
		expect(await userLink.textContent()).toBe(username);
		await expect(page.locator('.hn-header-right a').first()).toBeVisible();
		await expect(page.locator('.hn-header-right a[href="/logout"]')).toBeVisible();
	}

	for (const width of WIDTHS) {
		test(`ログイン時・最長ユーザー名・英語 UI・${width}px でサイト名を省略して1行に収まる`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 844 });
			const username = await signupNewUser(page, 'test1234', longestUsername());
			await page.goto('/');
			await expectSiteNameOmitted(page, username);
		});

		test(`ログイン時・最長ユーザー名・日本語 UI・${width}px でサイト名を省略して1行に収まる`, async ({
			browser
		}) => {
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
			const username = await signupNewUser(page, 'test1234', longestUsername());
			await page.goto('/');
			await expectSiteNameOmitted(page, username);
			await context.close();
		});
	}

	test('ログイン時・最長ユーザー名・英語 UI・480px でサイト名を省略して1行に収まる', async ({
		page
	}) => {
		await page.setViewportSize({ width: 480, height: 844 });
		const username = await signupNewUser(page, 'test1234', longestUsername());
		await page.goto('/');
		await expectSiteNameOmitted(page, username);
	});

	test('ログイン時・最長ユーザー名・日本語 UI・480px でサイト名を省略して1行に収まる', async ({
		browser
	}) => {
		const context = await browser.newContext({
			viewport: { width: 480, height: 844 },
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
		const username = await signupNewUser(page, 'test1234', longestUsername());
		await page.goto('/');
		await expectSiteNameOmitted(page, username);
		await context.close();
	});

	test('ログイン時・最長ユーザー名・500px ではサイト名を表示したまま1行に収まる', async ({
		page
	}) => {
		await page.setViewportSize({ width: 500, height: 844 });
		await signupNewUser(page, 'test1234', longestUsername());
		await page.goto('/');
		await expectSingleLineHeader(page);
		await expect(page.locator('.hn-header-site-name')).toBeVisible();
		await expect(page.locator('.hn-header-logo')).toBeVisible();
	});

	for (const width of WIDTHS) {
		test(`未ログイン・英語 UI・${width}px ではサイト名を表示したまま1行に収まる`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/');
			await expectSingleLineHeader(page);
			await expect(page.locator('.hn-header-site-name')).toBeVisible();
			await expect(page.locator('.hn-header-logo')).toBeVisible();
		});

		test(`未ログイン・日本語 UI・${width}px ではサイト名を表示したまま1行に収まる`, async ({
			browser
		}) => {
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
			await expect(page.locator('.hn-header-site-name')).toBeVisible();
			await expect(page.locator('.hn-header-logo')).toBeVisible();
			await context.close();
		});
	}
});
