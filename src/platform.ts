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

export type ScopeOs = 'linux' | 'darwin' | 'windows';
export type ScopeArch = 'amd64' | 'arm64';

export type PlatformTarget = {
  os: ScopeOs;
  arch: ScopeArch;
  archiveExt: 'tar.gz' | 'zip';
  binaryName: 'scope' | 'scope.exe';
};

export function resolvePlatform(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): PlatformTarget {
  const os = platform === 'win32' ? 'windows' : platform;
  if (os !== 'linux' && os !== 'darwin' && os !== 'windows') {
    throw new Error(`Unsupported operating system: ${platform}. Expected linux, darwin, or win32.`);
  }
  if (arch !== 'x64' && arch !== 'arm64') {
    throw new Error(`Unsupported architecture: ${arch}. Expected x64 or arm64.`);
  }
  return {
    os,
    arch: arch === 'x64' ? 'amd64' : 'arm64',
    archiveExt: os === 'windows' ? 'zip' : 'tar.gz',
    binaryName: os === 'windows' ? 'scope.exe' : 'scope',
  };
}

export function archiveFileName(version: string, target: PlatformTarget): string {
  return `scope_${version}_${target.os}_${target.arch}.${target.archiveExt}`;
}

export function releaseDownloadUrl(version: string, assetName: string): string {
  return `https://github.com/scopedb/scopedb-cli/releases/download/v${version}/${assetName}`;
}
