import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../../../../src');

const filesOf = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return filesOf(full);
    return full.endsWith('.ts') && !full.endsWith('.d.ts') ? [full] : [];
  });

// The build keeps dynamic imports as ESM and only appends ".js" (and the alias
// resolver drops a trailing "/index"), so importing a folder or its index works
// in development and in tests but fails in the built image.
const unresolved = filesOf(SRC).flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(/\bimport\(\s*'((?:@\/|\.)[^']+)'/g)]
    .map(([, specifier]) =>
      specifier.startsWith('@/')
        ? path.join(SRC, specifier.slice(2))
        : path.resolve(path.dirname(file), specifier)
    )
    .filter(
      (target) =>
        path.basename(target) === 'index' || !existsSync(`${target}.ts`)
    )
    .map(
      (target) => `${path.relative(SRC, file)} -> ${path.relative(SRC, target)}`
    )
);

describe('Dynamic imports', () => {
  it('name a file, never a folder or its index', () => {
    expect(unresolved).toEqual([]);
  });
});
