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

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export function parseChecksums(content: string): Map<string, string> {
  const checksums = new Map<string, string>();
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = /^([0-9a-fA-F]{64})  (\S.*)$/.exec(line);
    if (!match) throw new Error('Malformed entry in checksums.txt. Expected a SHA-256 digest and filename.');
    const [, digest, assetName] = match;
    if (checksums.has(assetName)) throw new Error(`Duplicate entry for ${assetName} in checksums.txt.`);
    checksums.set(assetName, digest.toLowerCase());
  }
  if (!checksums.size) throw new Error('No checksums found in checksums.txt.');
  return checksums;
}

export async function computeFileSha256(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

export async function verifyFileSha256(filePath: string, expectedSha256: string, assetName: string): Promise<void> {
  const actual = await computeFileSha256(filePath);
  if (actual !== expectedSha256.toLowerCase()) {
    throw new Error(`SHA-256 mismatch for ${assetName}: expected ${expectedSha256}, got ${actual}.`);
  }
}
