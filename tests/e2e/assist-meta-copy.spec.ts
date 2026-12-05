import { expect, test, type Page } from '@playwright/test';
import { signupNewUser } from './helpers';

/**
 * #186: 右下ドック上のメタ解説（.assist-meta）の新仕様。
 * meta.controls は短縮文になり、カルマ説明（meta.karma）はログイン中だけ半角スペース
 * 連結で末尾に足される。本文は左揃え。狭幅でも画面外にはみ出さず、ドックの
 * controls と重ならない。1テスト1観点（TC-E5, E7, E8, E12）。
 */

type Box = { x: number; y: number; width: number; height: number };

/** 2つの矩形が実際に重なっているか（隙間なしの隣接や交差なしは false）。 */
function boxesOverlap(a: Box, b: Box): boolean {
	const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return overlapX > 0 && overlapY > 0;
}

/** アシストスイッチを押して ON になったことを確認する。 */
async function turnAssistOn(page: Page): Promise<void> {
	const sw = page.locator('.assist-switch');
	await expect(sw).toHaveAttribute('aria-checked', 'false');
	await sw.click();
	await expect(sw).toHaveAttribute('aria-checked', 'true');
}

// en 系テストは「ブラウザ言語が英語なら解説の既定も英語」に依存するため、
// 既定デバイスのロケールに暗黙依存せず en-US を明示する（2026-12-05 レビュー指摘）。
// ja 系テストは /locale と /assist-locale で言語を明示的に設定するので影響しない。
test.use({ locale: 'en-US' });

test.describe('.assist-meta の文言と配置 (#186)', () => {
	test('TC-E5: ログイン済み＋アシストONで .assist-meta が (123) と「カルマ」を含む (ja)', async ({
		page
	}) => {
		await signupNewUser(page);
		await page.goto('/locale?lang=ja&next=/');
		await page.goto('/assist-locale?lang=ja&next=/');
		await page.waitForLoadState('networkidle');
		await turnAssistOn(page);

		const meta = page.locator('.assist-meta');
		await expect(meta).toBeVisible();
		// meta.controls の新短縮文（右上: サイトの言語・ドック: 解説の言語、という独立の言及）も同じ箱に出ている。
		await expect(meta).toContainText('サイトの表示言語は右上');
		await expect(meta).toContainText('互いに影響しません');
		// ログイン中だけ末尾に足される meta.karma。
		await expect(meta).toContainText('(123)');
		await expect(meta).toContainText('カルマ');
	});

	test('TC-E5: ログイン済み＋アシストONで .assist-meta が (123) と "karma" を含む (en)', async ({
		page
	}) => {
		await signupNewUser(page);
		await page.goto('/');
		await page.waitForLoadState('networkidle');
		await turnAssistOn(page);

		const meta = page.locator('.assist-meta');
		await expect(meta).toBeVisible();
		await expect(meta).toContainText('list of language names');
		await expect(meta).toContainText('independent');
		await expect(meta).toContainText('(123)');
		await expect(meta).toContainText('karma');
	});

	test('TC-E7: アシストONで .assist-meta の computed text-align が left', async ({ page }) => {
		await page.goto('/');
		await page.waitForLoadState('networkidle');
		await turnAssistOn(page);

		const meta = page.locator('.assist-meta');
		await expect(meta).toBeVisible();
		const textAlign = await meta.evaluate((el) => getComputedStyle(el).textAlign);
		expect(textAlign).toBe('left');
	});

	for (const width of [367, 368, 369]) {
		test(`TC-E8: viewport 幅 ${width}px で .assist-meta が画面外にはみ出さずドック controls と重ならない`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 667 });
			await page.goto('/locale?lang=ja&next=/');
			await page.goto('/assist-locale?lang=ja&next=/');
			await page.waitForLoadState('networkidle');
			await turnAssistOn(page);

			const meta = page.locator('.assist-meta');
			const controls = page.locator('.assist-dock-controls');
			await expect(meta).toBeVisible();
			await expect(controls).toBeVisible();

			const metaBox = await meta.boundingBox();
			const controlsBox = await controls.boundingBox();
			expect(metaBox).not.toBeNull();
			expect(controlsBox).not.toBeNull();
			expect(metaBox!.x).toBeGreaterThanOrEqual(0);
			expect(metaBox!.x + metaBox!.width).toBeLessThanOrEqual(width);
			expect(boxesOverlap(metaBox as Box, controlsBox as Box)).toBe(false);
		});
	}

	test('TC-E12: アシストONのトップ / で console error が発生しない', async ({ page }) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (e) => errors.push(String(e)));

		await page.goto('/locale?lang=ja&next=/');
		await page.goto('/assist-locale?lang=ja&next=/');
		await page.waitForLoadState('networkidle');
		await turnAssistOn(page);
		await expect(page.locator('.assist-meta')).toBeVisible();
		await page.waitForLoadState('networkidle');

		expect(errors).toEqual([]);
	});
});
