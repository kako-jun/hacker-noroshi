import { expect, test } from '@playwright/test';

/**
 * 解説言語（assistLang）と UI 言語（ui）の分離（2026-12-05、kako の決定）。
 * - 既定: UI は英語、解説はブラウザ言語（この spec は日本語文脈で回す）。
 * - 右下ドックの解説言語セレクタで解説だけが切り替わり、ヘッダ等の UI は不変。
 * - 右上の UI 切替をしても、解説の言語は不変。
 * - 保存は単一の settings cookie（noroshi-settings）に集約される。
 *
 * セレクタは 2026-12-06 の作り直しで、対応言語の名前を全部並べ、現在の言語は
 * リンクでない太字（.assist-lang-current）で示す形になった（単独トグルは廃止）。
 */

test.describe('解説言語と UI 言語の分離', () => {
	test.use({ locale: 'ja-JP' });

	test('日本語ブラウザでは初回から UI=英語・解説=日本語になる', async ({ page }) => {
		await page.goto('/');

		// UI は英語（ヘッダ nav が英語ラベル）。
		await expect(page.locator('.hn-header-nav a', { hasText: /^new$/ })).toBeVisible();
		// セレクタは対応言語を全部並べ、現在の解説言語（日本語）はリンクでない太字で示す。
		const select = page.locator('.assist-lang-select');
		await expect(select.locator('.assist-lang-current')).toHaveText('日本語');
		await expect(select.locator('.assist-lang-current')).toHaveAttribute('aria-current', 'true');
		await expect(select.locator('a.assist-lang-link')).toHaveCount(1);
		await expect(select.locator('a.assist-lang-link')).toHaveText('English');

		// アシストを ON にすると、画面解説（intro）が日本語で出る。
		const sw = page.locator('.assist-switch');
		await sw.click();
		await expect(sw).toHaveAttribute('aria-checked', 'true');
		await expect(page.locator('.assist-intro')).toContainText('ハッカーのろし');
		await expect(page.locator('.assist-switch-text')).toHaveText('アシスト');
	});

	test('解説だけ英語に切り替えると UI（ヘッダ）は英語のまま、解説が英語になる', async ({
		page
	}) => {
		await page.goto('/');
		const sw = page.locator('.assist-switch');
		await sw.click();
		await expect(page.locator('.assist-intro')).toContainText('ハッカーのろし');

		await page.locator('.assist-lang-select a.assist-lang-link', { hasText: /^English$/ }).click();

		// 現在の解説言語は English（太字・非リンク）に移り、解説は英語になる。
		await expect(page.locator('.assist-lang-select .assist-lang-current')).toHaveText('English');
		await expect(page.locator('.assist-lang-select a.assist-lang-link')).toHaveText('日本語');
		await expect(page.locator('.assist-intro')).toContainText('Hacker Noroshi');
		await expect(page.locator('.assist-switch-text')).toHaveText('Assist');
		// UI は不変（nav は英語ラベルのまま、右上リンクは「日本語」のまま）。
		await expect(page.locator('.hn-header-nav a', { hasText: /^new$/ })).toBeVisible();
		await expect(page.locator('.hn-header-right a', { hasText: /^日本語$/ })).toBeVisible();

		// 永続化: リロードしても解説は英語のまま。
		await page.reload();
		await expect(page.locator('.assist-intro')).toContainText('Hacker Noroshi');
	});

	test('UI を日本語に切り替えても解説の言語は変わらない', async ({ page }) => {
		await page.goto('/');
		const sw = page.locator('.assist-switch');
		await sw.click();
		// まず解説を英語にしておく。
		await page.locator('.assist-lang-select a.assist-lang-link', { hasText: /^English$/ }).click();
		await expect(page.locator('.assist-intro')).toContainText('Hacker Noroshi');

		// 右上から UI を日本語へ。
		await page.locator('.hn-header-right a', { hasText: /^日本語$/ }).click();

		// UI は日本語ラベルになるが、解説は英語のまま（セレクタの現在言語も English のまま）。
		await expect(page.locator('.hn-header-nav a', { hasText: /^新着$/ })).toBeVisible();
		await expect(page.locator('.assist-intro')).toContainText('Hacker Noroshi');
		await expect(page.locator('.assist-lang-select .assist-lang-current')).toHaveText('English');
	});

	test('設定は単一の settings cookie に { ui, assist, assistLang } で保存される', async ({
		page,
		context
	}) => {
		await page.goto('/');
		await page.locator('.assist-switch').click();
		await page.locator('.assist-lang-select a.assist-lang-link', { hasText: /^English$/ }).click();

		const cookies = await context.cookies();
		const settings = cookies.find((c) => c.name === 'noroshi-settings');
		expect(settings).toBeTruthy();
		const parsed = JSON.parse(decodeURIComponent(settings!.value));
		expect(parsed).toEqual({ ui: 'en', assist: true, assistLang: 'en' });
		// 旧形式の cookie は書かれない。
		expect(cookies.some((c) => c.name === 'locale')).toBe(false);
		expect(cookies.some((c) => c.name === 'assist')).toBe(false);
	});
});
