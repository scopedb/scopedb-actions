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

import * as core from '@actions/core';
import * as cache from '@actions/tool-cache';
import { accessSync, constants, lstatSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChecksums, verifyFileSha256 } from './checksum';
import { archiveFileName, releaseDownloadUrl, resolvePlatform, type PlatformTarget } from './platform';

export type InstallResult = { version: string; dir: string; scopePath: string; cacheHit: boolean };
export type ToolCacheClient = Pick<typeof cache, 'find' | 'downloadTool' | 'extractTar' | 'extractZip' | 'cacheDir'>;
export type InstallOptions = {
  version: string;
  target?: PlatformTarget;
  toolCache?: ToolCacheClient;
  addPath?: (dir: string) => void;
  info?: (msg: string) => void;
};

export async function installScope(options: InstallOptions): Promise<InstallResult> {
  const { version, target = resolvePlatform(), toolCache = cache, addPath = core.addPath, info = core.info } = options;
  const dir = toolCache.find('scope', version, target.arch);
  if (dir) {
    const scopePath = join(dir, target.binaryName);
    if (lstatSync(scopePath, { throwIfNoEntry: false })?.isFile() && (target.os === 'windows' || isExecutable(scopePath))) {
      info(`Using ScopeDB CLI ${version} from the tool cache.`);
      addPath(dir);
      return { version, dir, scopePath, cacheHit: true };
    }
  }

  const assetName = archiveFileName(version, target);
  info(`Downloading ${assetName} and verifying its SHA-256 digest.`);
  let zipTempDir: string | undefined;
  try {
    let archivePath: string;
    if (target.archiveExt === 'zip') {
      zipTempDir = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), 'scopedb-actions-'));
      archivePath = await toolCache.downloadTool(
        releaseDownloadUrl(version, assetName),
        join(zipTempDir, assetName),
      );
    } else {
      archivePath = await toolCache.downloadTool(releaseDownloadUrl(version, assetName));
    }
    const checksumsPath = await toolCache.downloadTool(releaseDownloadUrl(version, 'checksums.txt'));
    const checksums = parseChecksums(await readFile(checksumsPath, 'utf8'));
    const digest = checksums.get(assetName);
    if (!digest) throw new Error(`Missing SHA-256 entry for ${assetName} in checksums.txt.`);
    await verifyFileSha256(archivePath, digest, assetName);

    const extractedDir = target.archiveExt === 'zip'
      ? await toolCache.extractZip(archivePath)
      : await toolCache.extractTar(archivePath);
    const binaryPath = join(extractedDir, target.binaryName);
    if (!lstatSync(binaryPath, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Missing executable ${target.binaryName} in ${assetName}.`);
    }
    if (target.os !== 'windows') await chmod(binaryPath, 0o755);
    const cachedDir = await toolCache.cacheDir(extractedDir, 'scope', version, target.arch);
    addPath(cachedDir);
    return { version, dir: cachedDir, scopePath: join(cachedDir, target.binaryName), cacheHit: false };
  } finally {
    if (zipTempDir) {
      await rm(zipTempDir, { recursive: true, force: true });
    }
  }
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
