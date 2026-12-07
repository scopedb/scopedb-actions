import { expect, it } from 'vitest';
import { archiveFileName, releaseDownloadUrl, resolvePlatform } from '../src/platform';

it.each([
  ['linux', 'x64', 'linux', 'amd64', 'tar.gz', 'scope'],
  ['linux', 'arm64', 'linux', 'arm64', 'tar.gz', 'scope'],
  ['darwin', 'x64', 'darwin', 'amd64', 'tar.gz', 'scope'],
  ['darwin', 'arm64', 'darwin', 'arm64', 'tar.gz', 'scope'],
  ['win32', 'x64', 'windows', 'amd64', 'zip', 'scope.exe'],
  ['win32', 'arm64', 'windows', 'arm64', 'zip', 'scope.exe'],
] as const)('selects the %s %s release asset', (platform, arch, os, expected, archiveExt, binaryName) => {
  const target = resolvePlatform(platform, arch);
  expect(target).toEqual({ os, arch: expected, archiveExt, binaryName });
  const assetName = `scope_0.3.0_${os}_${expected}.${archiveExt}`;
  expect(archiveFileName('0.3.0', target)).toBe(assetName);
  expect(releaseDownloadUrl('0.3.0', assetName)).toBe(
    `https://github.com/scopedb/scopedb-cli/releases/download/v0.3.0/${assetName}`,
  );
});

it('rejects unsupported operating systems and architectures', () => {
  expect(() => resolvePlatform('freebsd', 'x64')).toThrow(/unsupported operating system: freebsd/i);
  expect(() => resolvePlatform('linux', 'ia32')).toThrow(/unsupported architecture: ia32/i);
});
