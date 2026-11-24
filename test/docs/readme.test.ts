import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const work = fileURLToPath(new URL('./.generated/', import.meta.url));
const tsc = `${root}node_modules/.bin/tsc`;

/** Type-checks standalone modules; `alma-sru-client` resolves to `src/` through the `source` export condition. */
async function typecheck(files: Record<string, string>): Promise<{ ok: boolean; output: string }> {
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  for (const [name, code] of Object.entries(files)) {
    await writeFile(`${work}${name}`, code);
  }
  await writeFile(
    `${work}tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        target: 'es2022',
        module: 'nodenext',
        moduleResolution: 'nodenext',
        customConditions: ['source'],
        types: ['node'],
        typeRoots: [`${root}node_modules/@types`],
        strict: true,
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        allowImportingTsExtensions: true,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['*.ts'],
    }),
  );
  try {
    await run(tsc, ['-p', `${work}tsconfig.json`], { cwd: root });
    return { ok: true, output: '' };
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    return { ok: false, output: `${stdout ?? ''}${stderr ?? ''}` };
  }
}

test('every ```ts block in README.md compiles (strict, nodenext)', async (t) => {
  t.after(() => rm(work, { recursive: true, force: true }));
  const readme = await readFile(`${root}README.md`, 'utf8');
  const blocks = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1] ?? '');
  assert.ok(blocks.length >= 10, `expected many examples, found ${blocks.length}`);
  const files = Object.fromEntries(blocks.map((code, i) => [`block${String(i + 1).padStart(2, '0')}.ts`, code]));
  const result = await typecheck(files);
  assert.ok(result.ok, result.output);
});

test('the README type check does catch errors (an index only offers the relations Alma supports)', async (t) => {
  t.after(() => rm(work, { recursive: true, force: true }));
  const result = await typecheck({
    'bad.ts': "import { Idx } from 'alma-sru-client/idx';\nIdx.inventoryNumber.lessThan('x');\n",
  });
  assert.equal(result.ok, false);
  assert.match(result.output, /lessThan/);
});
