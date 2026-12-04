import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';

/**
 * #186 の静的検査: 削除した旧仕様の残骸がリポジトリに残っていないことをソース走査で固定する。
 *
 * 旧仕様では /submit の種別説明が、HN 本来の灰色注記（.form-note）に専用クラスを足した
 * 常時表示の注記として描画され、ラベル辞書にも種別まわりの補助キーがあった。#186 で
 * その説明はアシストの青ヒント（.assist-hint）へ移り、旧クラスと旧キーは削除された。
 * ここが巻き戻ると「アシスト OFF でも自称つきの注記が見える」旧挙動が復活する。
 *
 * 注意: このファイル自身は検査対象の文字列リテラルを含むため、走査から除外する。
 * 許容される唯一の例外は e2e セレクタ内の `:not(.assist-note)`（旧クラスが付かない側を
 * 狙うための否定セレクタで、定義でも実使用でもない）。
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const selfPath = fileURLToPath(import.meta.url);

const TEXT_EXTENSIONS = new Set(['.ts', '.svelte', '.css', '.md', '.js', '.html']);

/** dir 配下のテキストファイルを再帰的に集める（隠しディレクトリと node_modules は除く）。 */
function collectFiles(dir: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...collectFiles(full));
		} else if (entry.isFile()) {
			const dot = entry.name.lastIndexOf('.');
			if (dot >= 0 && TEXT_EXTENSIONS.has(entry.name.slice(dot))) files.push(full);
		}
	}
	return files;
}

/** TC-S1 の走査対象: src/・tests/・docs/ 配下と DESIGN.md。 */
function scanTargets(): string[] {
	const files = [
		...collectFiles(join(repoRoot, 'src')),
		...collectFiles(join(repoRoot, 'tests')),
		...collectFiles(join(repoRoot, 'docs')),
		join(repoRoot, 'DESIGN.md')
	];
	return files.filter((f) => f !== selfPath);
}

function toRel(absPath: string): string {
	return relative(repoRoot, absPath).split(sep).join('/');
}

describe('#186 で削除した旧種別注記の残骸がない（静的検査）', () => {
	// TC-S1: 旧ラベルキーと旧クラスの参照が、許容例外（e2e セレクタの否定指定）を除き残っていない。
	it('TC-S1: 旧キーと旧クラスへの参照が src/・tests/・docs/・DESIGN.md に残っていない', () => {
		const legacyKey = 'story-type' + '-assist';
		const legacyClass = '.assist' + '-note';
		const allowedSelector = ':not(' + legacyClass + ')';

		const violations: string[] = [];
		for (const file of scanTargets()) {
			const content = readFileSync(file, 'utf8');
			if (content.includes(legacyKey)) {
				violations.push(`${toRel(file)}: 旧ラベルキーへの参照`);
			}
			// 許容例外の否定セレクタを取り除いてから旧クラスの残存を見る。
			const withoutAllowed = content.split(allowedSelector).join('');
			if (withoutAllowed.includes(legacyClass)) {
				violations.push(`${toRel(file)}: 旧クラスへの参照`);
			}
		}
		expect(violations, `旧仕様の残骸: ${JSON.stringify(violations)}`).toEqual([]);
	});

	// TC-S2: 旧クラスのスタイル定義が app.css にも各 .svelte の <style> にも残っていない。
	it('TC-S2: src/app.css と各 .svelte の <style> に旧クラスの定義が残っていない', () => {
		const legacyClass = '.assist' + '-note';
		const violations: string[] = [];

		const appCss = readFileSync(join(repoRoot, 'src', 'app.css'), 'utf8');
		if (appCss.includes(legacyClass)) violations.push('src/app.css');

		for (const file of collectFiles(join(repoRoot, 'src'))) {
			if (!file.endsWith('.svelte')) continue;
			const content = readFileSync(file, 'utf8');
			const styleBlocks = content.match(/<style[^>]*>[\s\S]*?<\/style>/g) ?? [];
			for (const block of styleBlocks) {
				if (block.includes(legacyClass)) violations.push(toRel(file));
			}
		}
		expect(violations, `旧クラスの定義が残っているファイル: ${JSON.stringify(violations)}`).toEqual(
			[]
		);
	});
});
