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
import { installScope } from './install';
import { authenticateOidc, DEFAULT_AUDIENCE } from './oidc';
import { resolveVersion } from './version';

export type ActionInputs = { version: string; workspaceId: string; audience: string; token: string };
export type RunDeps = {
  getInput: (name: string) => string;
  setOutput: typeof core.setOutput;
  setFailed: typeof core.setFailed;
  warning: typeof core.warning;
  info: typeof core.info;
  resolveVersion: typeof resolveVersion;
  installScope: typeof installScope;
  authenticateOidc: typeof authenticateOidc;
};

export function readInputs(getInput: (name: string) => string = core.getInput): ActionInputs {
  return {
    version: getInput('version').trim() || 'latest',
    workspaceId: getInput('workspace-id').trim(),
    audience: getInput('audience').trim() || DEFAULT_AUDIENCE,
    token: getInput('token').trim(),
  };
}

export async function run(deps: Partial<RunDeps> = {}): Promise<void> {
  const { getInput, setOutput, setFailed, warning, info } = { ...core, ...deps };
  let inputs: ActionInputs | undefined;
  try {
    inputs = readInputs(getInput);
    const { workspaceId, audience, token } = inputs;
    const version = await (deps.resolveVersion ?? resolveVersion)(inputs.version, { token });
    const result = await (deps.installScope ?? installScope)({ version, info });
    if (workspaceId) {
      await (deps.authenticateOidc ?? authenticateOidc)({ workspaceId, audience });
    } else if (audience !== DEFAULT_AUDIENCE) {
      warning('The audience input is ignored without a workspace-id.');
    }
    setOutput('version', result.version);
    setOutput('scope-path', result.scopePath);
    setOutput('authenticated', String(Boolean(workspaceId)));
  } catch (error) {
    let message = error instanceof Error ? error.message : 'ScopeDB CLI setup failed.';
    for (const secret of [inputs?.token, process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, process.env.SCOPEDB_OIDC_TOKEN]) {
      if (secret) message = message.replaceAll(secret, '***');
    }
    setFailed(message);
  }
}
