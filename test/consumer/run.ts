// U27: install check. Packs the library, installs the tarball into a fresh project, type-checks a consumer file
// under `nodenext` and runs it with node. Needs network for the npm install (CI); not part of `npm test`.
// Run via `npm run test:consumers` (which builds `dist/` first).
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  devDependencies: Record<string, string>;
};
const work = mkdtempSync(join(tmpdir(), 'sru-consumer-'));

function run(command: string, args: string[], cwd: string): string {
  console.log(`$ ${command} ${args.join(' ')}`);
  const out = execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (out.trim()) console.log(out.trimEnd());
  return out;
}

try {
  const packDir = join(work, 'pack');
  const project = join(work, 'project');
  mkdirSync(packDir);
  mkdirSync(project);

  // Same install rules as the library itself (no install scripts); npm uses the project's .npmrc.
  run('npm', ['pack', '--pack-destination', packDir, '--ignore-scripts'], root);
  const tarball = readdirSync(packDir).find((f) => f.endsWith('.tgz'));
  if (tarball === undefined) throw new Error('npm pack produced no tarball');

  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  writeFileSync(join(project, '.npmrc'), 'ignore-scripts=true\nengine-strict=true\n');
  writeFileSync(
    join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'es2022',
        module: 'nodenext',
        moduleResolution: 'nodenext',
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        allowImportingTsExtensions: true,
        types: ['node'],
      },
      include: ['smoke.ts'],
    }),
  );
  copyFileSync(new URL('./smoke.ts', import.meta.url), join(project, 'smoke.ts'));

  run(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      join(packDir, tarball),
      `typescript@${pkg.devDependencies.typescript}`,
      `@types/node@${pkg.devDependencies['@types/node']}`,
    ],
    project,
  );
  run(join(project, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.json'], project);
  const out = run('node', ['smoke.ts'], project);
  if (!out.includes('consumer smoke test ok')) throw new Error('smoke test did not report success');
  const help = run(join(project, 'node_modules', '.bin', 'alma-sru-generate'), ['--help'], project);
  if (!/--url/.test(help)) throw new Error('alma-sru-generate --help printed no usage');
  console.log('consumer install check ok');
} finally {
  rmSync(work, { recursive: true, force: true });
}
