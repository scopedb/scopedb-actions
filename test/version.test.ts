import { expect, it, vi } from 'vitest';
import { isExactVersion, normalizeVersionTag, RELEASES_API_BASE, resolveVersion, type FetchFn } from '../src/version';

it.each([
  ['0.3.0', '0.3.0'],
  ['v0.3.0', '0.3.0'],
  ['0.4.0-rc.1', '0.4.0-rc.1'],
])('resolves exact version %s offline', async (spec, version) => {
  const fetchFn = vi.fn<FetchFn>();
  expect(isExactVersion(spec)).toBe(true);
  expect(normalizeVersionTag(spec)).toBe(version);
  expect(await resolveVersion(spec, { fetchFn })).toBe(version);
  expect(fetchFn).not.toHaveBeenCalled();
});

it.each([undefined, '', 'github-token'])('looks up latest with the configured API credentials (%s)', async (token) => {
  const fetchFn = vi.fn<FetchFn>().mockResolvedValue(Response.json({ tag_name: 'v0.4.0' }));
  expect(await resolveVersion('latest', { token, fetchFn })).toBe('0.4.0');
  const [[url, options]] = fetchFn.mock.calls;
  expect(url).toBe(`${RELEASES_API_BASE}/releases/latest`);
  expect(options?.redirect).toBe('error');
  const headers = new Headers(options?.headers);
  expect(headers.get('accept')).toBe('application/vnd.github+json');
  expect(headers.get('user-agent')).toBe('scopedb-setup-scope');
  expect(headers.get('authorization')).toBe(token ? `Bearer ${token}` : null);
});

it.each(['0.3', '0.3.x', '^0.3.0'])('finds the highest stable release across pages for %s', async (spec) => {
  const release = { tag_name: 'v0.3.1', draft: false, prerelease: false };
  const releases = [
    ...Array(96).fill(release),
    { ...release, tag_name: 'v0.3.15+build.1' },
    { ...release, tag_name: 'v0.3.12', draft: true },
    { ...release, tag_name: 'v0.3.11', prerelease: true },
    { ...release, tag_name: 'v0.3.10-rc.1', prerelease: true },
  ];
  const fetchFn = vi.fn<FetchFn>()
    .mockResolvedValueOnce(Response.json(releases))
    .mockResolvedValueOnce(Response.json([{ ...release, tag_name: 'v0.4.0' }, { ...release, tag_name: 'v0.3.9' }]));
  expect(await resolveVersion(spec, { fetchFn })).toBe('0.3.9');
  expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
    `${RELEASES_API_BASE}/releases?per_page=100&page=1`,
    `${RELEASES_API_BASE}/releases?per_page=100&page=2`,
  ]);
});

it('reports API failures with rate-limit guidance for 403 and 429', async () => {
  for (const expected of [403, 429, 502]) {
    const fetchFn = vi.fn<FetchFn>().mockResolvedValue(new Response(null, { status: expected }));
    await expect(resolveVersion('latest', { fetchFn })).rejects.toThrow(
      expected === 502 ? /HTTP 502/ : new RegExp(`HTTP ${expected}.*rate limit`),
    );
  }
});

it('reports unmatched ranges and rejects invalid input before lookup', async () => {
  const fetchFn = vi.fn<FetchFn>().mockResolvedValue(Response.json([]));
  expect(isExactVersion('1.2.3+build.1')).toBe(false);
  expect(() => normalizeVersionTag('v1.2.3+build.1')).toThrow(/build metadata/i);
  await expect(resolveVersion('1.2.3+build.1', { fetchFn })).rejects.toThrow(/build metadata/i);
  await expect(resolveVersion('=1.2.3+build.1', { fetchFn })).rejects.toThrow(/build metadata/i);
  await expect(resolveVersion('invalid', { fetchFn })).rejects.toThrow(/invalid.*range/i);
  expect(fetchFn).not.toHaveBeenCalled();
  await expect(resolveVersion('1.x', { fetchFn })).rejects.toThrow(/no stable.*matches "1.x"/i);
});
