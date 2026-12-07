// Copyright 2026 ScopeDB, Inc.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outfile: 'dist/index.js',
  metafile: true,
});

const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (match) packages.add(match[1]);
}

const sections = [
  'Third-party software notices for dependencies bundled into dist/index.js.',
  '',
];

for (const name of [...packages].sort()) {
  const pkgDir = join('node_modules', name);
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  const licenseFile = readdirSync(pkgDir)
    .filter((file) => /^license(?:\..+)?$/i.test(file))
    .sort()[0];
  if (!licenseFile) {
    throw new Error(`Missing license file for bundled dependency ${name}.`);
  }
  const licenseText = readFileSync(join(pkgDir, licenseFile), 'utf8').trim();
  sections.push(
    '========================================================================',
    `${pkg.name} ${pkg.version} (${pkg.license ?? 'see license text'})`,
    '------------------------------------------------------------------------',
    licenseText,
    '',
  );
}

writeFileSync('dist/licenses.txt', `${sections.join('\n')}\n`, 'utf8');
