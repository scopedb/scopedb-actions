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
import { HttpClient } from '@actions/http-client';

export const DEFAULT_AUDIENCE = 'https://control.scopedb.cloud';

export type OidcClient = {
  getIDToken: (audience?: string) => Promise<string>;
  setSecret: (secret: string) => void;
  exportVariable: (name: string, val: string) => void;
};

export type OidcOptions = { workspaceId: string; audience: string; env?: NodeJS.ProcessEnv; client?: OidcClient };

export async function authenticateOidc(options: OidcOptions): Promise<void> {
  const { workspaceId, audience, env = process.env, client } = options;
  const requestUrl = env.ACTIONS_ID_TOKEN_REQUEST_URL?.trim();
  const requestToken = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN?.trim();
  if (!requestUrl || !requestToken) {
    throw new Error("GitHub did not expose an OIDC token endpoint; grant the job 'permissions: id-token: write'.");
  }
  let endpoint: URL;
  try {
    endpoint = new URL(requestUrl);
  } catch {
    throw new Error('GitHub exposed an invalid OIDC token endpoint URL.');
  }
  if (endpoint.protocol !== 'https:') {
    throw new Error('GitHub OIDC token endpoint must use HTTPS.');
  }

  const resolvedClient: OidcClient = client ?? {
    getIDToken: (aud?: string) => requestIdToken(endpoint, requestToken, aud),
    setSecret: core.setSecret,
    exportVariable: core.exportVariable,
  };

  let token: string;
  try {
    token = await resolvedClient.getIDToken(audience);
  } catch {
    throw new Error('GitHub could not issue an OIDC token. Check the job permissions and token audience.');
  }
  if (!token?.trim()) throw new Error('GitHub did not return an OIDC token.');
  try {
    resolvedClient.setSecret(token);
    resolvedClient.exportVariable('SCOPEDB_OIDC_TOKEN', token);
    resolvedClient.exportVariable('SCOPEDB_WORKSPACE_ID', workspaceId);
  } catch {
    throw new Error('Could not export the ScopeDB OIDC credentials to the job environment.');
  }
}

async function requestIdToken(endpoint: URL, requestToken: string, audience?: string): Promise<string> {
  const url = new URL(endpoint.toString());
  if (audience) {
    url.searchParams.set('audience', audience);
  }
  const http = new HttpClient('scopedb-setup-scope', [], { allowRedirects: false });
  const response = await http.get(url.toString(), {
    Authorization: `Bearer ${requestToken}`,
    Accept: 'application/json',
  });
  const status = response.message.statusCode ?? 0;
  const body = await response.readBody();
  if (status !== 200) {
    throw new Error(`OIDC token endpoint returned HTTP ${status}.`);
  }
  const parsed = JSON.parse(body) as { value?: unknown };
  return typeof parsed.value === 'string' ? parsed.value : '';
}
