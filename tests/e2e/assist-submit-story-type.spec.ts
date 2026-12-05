import { expect, test, type Page } from '@playwright/test';
import { signupNewUser } from './helpers';

/**
 * #186: /submit の種別まわりのアシスト仕様。
 * 種別の説明はアシストの青ヒント（種別 select 直下の .assist-hint）に移り、HN 本来の
 * 灰色注記（.form-note）からは種別・操作補助への言及が消えた。アシスト OFF では
 * 種別ヒントが消え、素の HN 画面（注記は URL の1文だけ）に戻るのが今回の核心。
 * 1テスト1観点（TC-E1〜E4, E6, E9〜E12）。
 */

/** 種別 select の直下に出る種別ヒント（select の兄弟要素）。 */
function storyTypeHint(page: Page) {
	return page.locator('select[name="storyType"] + .assist-hint');
}

/** ログイン済みで ja ロケールの /submit を開き、networkidle まで待つ。 */
async function gotoSubmitJa(page: Page): Promise<void> {
	await signupNewUser(page);
	await page.goto('/locale?lang=ja&next=/submit');
	await page.goto('/assist-locale?lang=ja&next=/submit');
	await page.waitForLoadState('networkidle');
}

/** アシストスイッチを押して ON になったことを確認する。 */
async function turnAssistOn(page: Page): Promise<void> {
	const sw = page.locator('.assist-switch');
	await expect(sw).toHaveAttribute('aria-checked', 'false');
	await sw.click();
	await expect(sw).toHaveAttribute('aria-checked', 'true');
}

/** .form-note 群のどれも、種別まわりの旧言及を含まないことを確認する。 */
async function expectFormNotesFreeOfTypeMentions(page: Page): Promise<void> {
	const notes = page.locator('.form-note');
	const count = await notes.count();
	expect(count, '.form-note が1件も無いと検査が空回りする').toBeGreaterThan(0);
	for (let i = 0; i < count; i++) {
		const text = (await notes.nth(i).textContent()) ?? '';
		for (const banned of ['種別', '操作補助', 'Ask HN:', 'Show HN:']) {
			expect(text, `.form-note[${i}] に「${banned}」が残っている: ${text}`).not.toContain(banned);
		}
	}
}

test.describe('/submit の種別アシスト (#186)', () => {
	test('TC-E1: アシストONで種別 select 直下に ja の種別ヒントが可視表示される', async ({ page }) => {
		await gotoSubmitJa(page);
		await turnAssistOn(page);

		const hint = storyTypeHint(page);
		await expect(hint).toBeVisible();
		await expect(hint).toContainText('種別');
		await expect(hint).toContainText('「質問」を選ぶと Ask');
		await expect(hint).toContainText('「作ったもの」を選ぶと Show');
	});

	test('TC-E2: アシストOFF（既定・ON→OFF 切替後とも）では種別ヒントが消え、種別への言及が注記に残らない', async ({
		page
	}) => {
		await gotoSubmitJa(page);
		const hint = storyTypeHint(page);

		// 既定 OFF: ヒント不可視で、注記にもページの可視テキストにも旧言及が無い。
		// （種別 select のラベル「種別」自体は HN コア UI なので対象外。狙うのは注記とヒント。）
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'false');
		await expect(hint).toBeHidden();
		await expectFormNotesFreeOfTypeMentions(page);
		expect(await page.locator('body').innerText()).not.toContain('操作補助');

		// ON にすると出て、OFF に戻すと再び消える（切替後の残存も見ない）。
		await turnAssistOn(page);
		await expect(hint).toBeVisible();
		await page.locator('.assist-switch').click();
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'false');
		await expect(hint).toBeHidden();
		await expectFormNotesFreeOfTypeMentions(page);
		expect(await page.locator('body').innerText()).not.toContain('操作補助');
	});

	test('TC-E3: en では ON で en 種別ヒント、OFF で消滅し、URL 注記は "Leave url blank for a text post." の完全文', async ({
		page
	}) => {
		await signupNewUser(page);
		await page.goto('/submit');
		await page.waitForLoadState('networkidle');
		const hint = storyTypeHint(page);

		await turnAssistOn(page);
		await expect(hint).toBeVisible();
		await expect(hint).toContainText('Type.');
		await expect(hint).toContainText('Ask for a question');

		await page.locator('.assist-switch').click();
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'false');
		await expect(hint).toBeHidden();

		// en の URL 注記はこの1文だけ（旧仕様の種別への追記が無い）。
		await expect(page.locator('.form-note').first()).toHaveText('Leave url blank for a text post.');
	});

	test('TC-E4: ja の .form-note 群は「種別」「操作補助」「Ask HN:」「Show HN:」を一切含まない', async ({
		page
	}) => {
		await gotoSubmitJa(page);
		await turnAssistOn(page);
		await expectFormNotesFreeOfTypeMentions(page);
	});

	test('TC-E6: .form-note はちょうど2件で、先頭が URL 注記、次が poll 注記である', async ({
		page
	}) => {
		await gotoSubmitJa(page);
		const notes = page.locator('.form-note');
		await expect(notes).toHaveCount(2);
		await expect(notes.nth(0)).toContainText('URLを空にするとテキスト投稿になります。');
		await expect(notes.nth(1)).toContainText('投票を投稿');
	});

	test('TC-E9: 狭幅375px・アシストONでも種別ヒントが横スクロールを生まない', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 667 });
		await gotoSubmitJa(page);
		await turnAssistOn(page);

		const hint = storyTypeHint(page);
		await expect(hint).toBeVisible();
		const box = await hint.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(375);

		const hasHorizontalScroll = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth
		);
		expect(hasHorizontalScroll).toBe(false);
	});

	test('TC-E10: /submit でアシストON→リロードで可視のまま、OFF→リロードで不可視のまま（cookie 永続）', async ({
		page
	}) => {
		await gotoSubmitJa(page);
		const hint = storyTypeHint(page);

		await turnAssistOn(page);
		await expect(hint).toBeVisible();
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'true');
		await expect(hint).toBeVisible();

		await page.locator('.assist-switch').click();
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'false');
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(page.locator('.assist-switch')).toHaveAttribute('aria-checked', 'false');
		await expect(hint).toBeHidden();
	});

	test('TC-E11: アシストONのまま ja→en に切り替えると種別ヒントとメタ解説が en 文言になり ja 文言が混在しない', async ({
		page
	}) => {
		await gotoSubmitJa(page);
		await turnAssistOn(page);
		const hint = storyTypeHint(page);
		await expect(hint).toContainText('種別');

		await page.locator('.hn-header-right a', { hasText: /^English$/ }).click();
		await page.waitForLoadState('networkidle');
		await expect(page).toHaveURL(/\/submit/);

		await expect(hint).toBeVisible();
		await expect(hint).toContainText('Type.');
		await expect(hint).toContainText('Ask for a question');
		await expect(hint).not.toContainText('種別');
		await expect(hint).not.toContainText('質問');

		const meta = page.locator('.assist-meta');
		await expect(meta).toBeVisible();
		await expect(meta).toContainText('Assist');
		await expect(meta).toContainText('「日本語」');
		await expect(meta).not.toContainText('表示言語は右上の');
	});

	test('TC-E12: アシストONの /submit で console error が発生しない', async ({ page }) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (e) => errors.push(String(e)));

		await gotoSubmitJa(page);
		await turnAssistOn(page);
		await expect(storyTypeHint(page)).toBeVisible();
		await page.waitForLoadState('networkidle');

		expect(errors).toEqual([]);
	});
});
