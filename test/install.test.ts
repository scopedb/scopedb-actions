import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installScope, type ToolCacheClient } from '../src/install';
import { archiveFileName, releaseDownloadUrl, resolvePlatform } from '../src/platform';

const version = '0.3.0';
const digest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const toolCache = {
  find: vi.fn<ToolCacheClient['find']>(),
  downloadTool: vi.fn<ToolCacheClient['downloadTool']>(),
  extractTar: vi.fn<ToolCacheClient['extractTar']>(),
  extractZip: vi.fn<ToolCacheClient['extractZip']>(),
  cacheDir: vi.fn<ToolCacheClient['cacheDir']>(),
};
const addPath = vi.fn();
const info = vi.fn();
let root: string;
let cache: string;
let extracted: string;
let archive: string;
let manifest: string;

beforeEach(async () => {
  vi.resetAllMocks();
  root = await mkdtemp(join(tmpdir(), 'scopedb-actions-'));
  cache = join(root, 'cache');
  extracted = join(root, 'extracted');
  archive = join(root, 'archive');
  manifest = join(root, 'checksums.txt');
  await mkdir(cache);
  await mkdir(extracted);
  await writeFile(archive, 'abc');
  toolCache.find.mockReturnValue('');
  toolCache.downloadTool.mockImplementation(async (url) => url.endsWith('/checksums.txt') ? manifest : archive);
  toolCache.extractZip.mockResolvedValue(extracted);
  toolCache.extractTar.mockResolvedValue(extracted);
  toolCache.cacheDir.mockResolvedValue(cache);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('uses the cached executable without downloading', async () => {
  const target = resolvePlatform('darwin', 'arm64');
  const scopePath = join(cache, 'scope');
  await writeFile(scopePath, '', { mode: 0o755 });
  toolCache.find.mockReturnValue(cache);
  expect(await installScope({ version, target, toolCache, addPath, info })).toEqual({
    version, dir: cache, scopePath, cacheHit: true,
  });
  expect(toolCache.find).toHaveBeenCalledWith('scope', version, 'arm64');
  expect(toolCache.downloadTool).not.toHaveBeenCalled();
  expect(addPath).toHaveBeenCalledWith(cache);
});

it('reinstalls when a cached Unix binary is not executable', async () => {
  if (process.platform === 'win32') return;
  const target = resolvePlatform('linux', 'x64');
  const assetName = archiveFileName(version, target);
  await writeFile(join(cache, 'scope'), '', { mode: 0o644 });
  await writeFile(manifest, `${digest}  ${assetName}\n`);
  await writeFile(join(extracted, 'scope'), '', { mode: 0o600 });
  toolCache.find.mockReturnValue(cache);
  expect(await installScope({ version, target, toolCache, addPath, info })).toEqual({
    version, dir: cache, scopePath: join(cache, 'scope'), cacheHit: false,
  });
  expect(toolCache.downloadTool).toHaveBeenCalledTimes(2);
  expect(toolCache.cacheDir).toHaveBeenCalledWith(extracted, 'scope', version, 'amd64');
});

it.each(['linux', 'win32'] as const)('verifies, extracts, and caches the %s executable', async (platform) => {
  const target = resolvePlatform(platform, 'x64');
  const assetName = archiveFileName(version, target);
  const binaryPath = join(extracted, target.binaryName);
  await writeFile(manifest, `${digest}  ${assetName}\n`);
  await writeFile(binaryPath, '', { mode: 0o600 });
  toolCache.find.mockReturnValue(cache);
  expect(await installScope({ version, target, toolCache, addPath, info })).toEqual({
    version, dir: cache, scopePath: join(cache, target.binaryName), cacheHit: false,
  });
  if (platform === 'win32') {
    expect(toolCache.downloadTool.mock.calls).toEqual([
      [releaseDownloadUrl(version, assetName), expect.stringMatching(new RegExp(`${assetName.replaceAll('.', '\\.')}$`))],
      [releaseDownloadUrl(version, 'checksums.txt')],
    ]);
  } else {
    expect(toolCache.downloadTool.mock.calls).toEqual([
      [releaseDownloadUrl(version, assetName)], [releaseDownloadUrl(version, 'checksums.txt')],
    ]);
  }
  expect(toolCache.extractTar.mock.calls).toEqual(platform === 'linux' ? [[archive]] : []);
  expect(toolCache.extractZip.mock.calls).toEqual(platform === 'win32' ? [[archive]] : []);
  if (process.platform !== 'win32') {
    expect((await stat(binaryPath)).mode & 0o777).toBe(platform === 'linux' ? 0o755 : 0o600);
  }
  expect(toolCache.cacheDir).toHaveBeenCalledWith(extracted, 'scope', version, 'amd64');
  expect(addPath).toHaveBeenCalledWith(cache);
});

it.each([
  ['missing checksum', /missing SHA-256 entry/i],
  ['wrong checksum', /SHA-256 mismatch/i],
  ['missing binary', /missing executable scope/i],
] as const)('fails closed on %s', async (failure, expected) => {
  const target = resolvePlatform('linux', 'x64');
  const assetName = archiveFileName(version, target);
  await writeFile(manifest, `${failure === 'wrong checksum' ? '0'.repeat(64) : digest}  ${failure === 'missing checksum' ? 'other' : assetName}`);
  await expect(installScope({ version, target, toolCache, addPath, info })).rejects.toThrow(expected);
  expect(toolCache.extractTar).toHaveBeenCalledTimes(failure === 'missing binary' ? 1 : 0);
  expect(toolCache.cacheDir).not.toHaveBeenCalled();
  expect(addPath).not.toHaveBeenCalled();
});
