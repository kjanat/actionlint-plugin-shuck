import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

interface Context {
	directory: string;
	run: (args: string[], expected?: number) => Promise<string>;
	runResult: (args: string[], expected?: number) => Promise<{ stdout: string; stderr: string }>;
}

const workflow = `on: push
permissions: {}
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - shell: bash
        run: echo $HOME
`;

const configuration = `lint:
  rules:
    correctness:
      shuck:
        level: warn
        options:
          select: [S001]
`;

export async function prepare({ directory }: Pick<Context, 'directory'>): Promise<void> {
	await writeFile(join(directory, 'workflow.yml'), workflow);
	await mkdir(join(directory, '.github'), { recursive: true });
	await writeFile(join(directory, '.github/actionlint.yaml'), configuration);
}

function object(value: unknown): Record<string, unknown> {
	assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value));
	return Object.fromEntries(Object.entries(value));
}

export async function verify({ run }: Context): Promise<{ checks: string[]; probe: string[] }> {
	const probe = ['check', '--json', '--no-tool', 'shellcheck', '--no-tool', 'ruff', 'workflow.yml'];
	const result = object(JSON.parse(await run(probe)));
	assert.equal(result.completed, true);
	assert.equal(result.exit_code, 0);
	assert.ok(Array.isArray(result.diagnostics));
	assert.equal(result.diagnostics.length, 1);
	const diagnostic = object(result.diagnostics[0]);
	assert.equal(diagnostic.rule, 'shuck');
	assert.equal(diagnostic.code, 'S001');
	assert.equal(diagnostic.severity, 'warning');
	assert.equal(diagnostic.message, 'quote parameter expansions to avoid word splitting and globbing');
	assert.deepEqual(diagnostic.start, { line: 8, column: 19 });
	assert.deepEqual(diagnostic.end, { line: 8, column: 24 });
	return { checks: ['S001 through the Shuck analyzer component', 'S001 workflow position'], probe };
}
