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

import { HttpClient } from '@actions/http-client';
import semver from 'semver';

export const CLI_REPO_OWNER = 'scopedb';
export const CLI_REPO_NAME = 'scopedb-cli';
export const RELEASES_API_BASE = `https://api.github.com/repos/${CLI_REPO_OWNER}/${CLI_REPO_NAME}`;

export type GitHubRelease = { tag_name: string; draft: boolean; prerelease: boolean };
export type FetchFn = typeof fetch;
export type ResolveVersionOptions = { token?: string; fetchFn?: FetchFn };

export function normalizeVersionTag(raw: string): string {
  if (raw.includes('+')) {
    throw new Error('ScopeDB CLI versions with SemVer build metadata (+build) are unsupported by the tool cache.');
  }
  if (!isExactVersion(raw)) {
    throw new Error(`Invalid ScopeDB CLI version tag: "${raw}".`);
  }
  return raw.trim().replace(/^v/, '');
}

export function isExactVersion(spec: string): boolean {
  return !spec.includes('+') && semver.valid(spec.trim()) !== null;
}

export async function resolveVersion(spec: string, options: ResolveVersionOptions = {}): Promise<string> {
  spec = spec.trim();
  if (spec.includes('+')) {
    return normalizeVersionTag(spec);
  }
  if (semver.valid(spec) !== null) {
    return normalizeVersionTag(spec);
  }

  const { token, fetchFn = proxyAwareFetch } = options;
  if (spec === 'latest') {
    const release = await fetchJson(`${RELEASES_API_BASE}/releases/latest`, token, fetchFn);
    if (!release || typeof release !== 'object' || !('tag_name' in release) || typeof release.tag_name !== 'string') {
      throw new Error('GitHub returned a release without a version tag.');
    }
    return normalizeVersionTag(release.tag_name);
  }

  const range = semver.validRange(spec);
  if (!spec || range === null) {
    throw new Error(`Invalid ScopeDB CLI version or semver range: "${spec}".`);
  }
  const versions = await listStableVersions(token, fetchFn);
  const match = semver.maxSatisfying(versions, range);
  if (!match) {
    throw new Error(`No stable ScopeDB CLI release matches "${spec}".`);
  }
  return match;
}

async function fetchJson(url: string, token: string | undefined, fetchFn: FetchFn): Promise<unknown> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'scopedb-setup-scope',
  };
  if (token?.trim() && new URL(url).origin === 'https://api.github.com') {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  const response = await fetchFn(url, { headers, redirect: 'error' });
  if (response.status === 403 || response.status === 429) {
    throw new Error(`GitHub Releases API denied the request (HTTP ${response.status}). Check the token or retry after the rate limit resets. An exact CLI version skips this lookup.`);
  }
  if (!response.ok) {
    throw new Error(`GitHub Releases API request to ${url} failed (HTTP ${response.status}).`);
  }
  return response.json();
}

async function proxyAwareFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const headers: Record<string, string> = {};
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => {
      headers[key] = value;
    });
  }
  const client = new HttpClient('scopedb-setup-scope', [], { allowRedirects: false });
  const response = await client.get(url, headers);
  const status = response.message.statusCode ?? 0;
  const body = await response.readBody();
  if (status >= 300 && status < 400) {
    throw new Error(`Unexpected redirect (HTTP ${status}) from ${url}.`);
  }
  return new Response(status === 204 || status === 304 ? null : body, { status });
}

async function listStableVersions(token: string | undefined, fetchFn: FetchFn): Promise<string[]> {
  const versions: string[] = [];
  for (let page = 1; ; page++) {
    const releases = await fetchJson(`${RELEASES_API_BASE}/releases?per_page=100&page=${page}`, token, fetchFn);
    if (!Array.isArray(releases)) {
      throw new Error('GitHub returned an invalid releases list.');
    }
    for (const release of releases as GitHubRelease[]) {
      if (release?.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string') {
        continue;
      }
      if (isExactVersion(release.tag_name) && !semver.prerelease(release.tag_name)) {
        versions.push(normalizeVersionTag(release.tag_name));
      }
    }
    if (releases.length < 100) {
      return versions;
    }
  }
}
