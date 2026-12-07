import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { computeFileSha256, parseChecksums, verifyFileSha256 } from '../src/checksum';

const digest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

it('parses the release manifest and rejects malformed, empty, or duplicate entries', () => {
  const content = `${digest}  scope.tar.gz\r\n\r\n${digest.toUpperCase()}  scope.zip\r\n`;
  expect(parseChecksums(content)).toEqual(new Map([['scope.tar.gz', digest], ['scope.zip', digest]]));
  expect(() => parseChecksums('1234  scope.zip')).toThrow(/malformed/i);
  expect(() => parseChecksums(' \n')).toThrow(/no checksums/i);
  expect(() => parseChecksums(content + content)).toThrow(/duplicate/i);
});

it('verifies the file against its SHA-256 digest and identifies a mismatched archive', async () => {
  const root = await mkdtemp(join(tmpdir(), 'scopedb-actions-'));
  const filePath = join(root, 'scope.zip');
  try {
    await writeFile(filePath, 'abc');
    expect(await computeFileSha256(filePath)).toBe(digest);
    await verifyFileSha256(filePath, digest.toUpperCase(), 'scope.zip');
    await expect(verifyFileSha256(filePath, '0'.repeat(64), 'scope.zip')).rejects.toThrow(
      `SHA-256 mismatch for scope.zip: expected ${'0'.repeat(64)}, got ${digest}`,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
