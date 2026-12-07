import { beforeEach, expect, it, vi } from 'vitest';
import { run, type RunDeps } from '../src/main';
import { DEFAULT_AUDIENCE } from '../src/oidc';

const result = { version: '0.3.0', dir: '/tools', scopePath: '/tools/scope', cacheHit: false };
const deps = {
  getInput: vi.fn<RunDeps['getInput']>(),
  setOutput: vi.fn(),
  setFailed: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  resolveVersion: vi.fn<RunDeps['resolveVersion']>(),
  installScope: vi.fn<RunDeps['installScope']>(),
  authenticateOidc: vi.fn<RunDeps['authenticateOidc']>(),
};
let inputs: Record<string, string>;

beforeEach(() => {
  vi.resetAllMocks();
  inputs = { token: ' github-token ' };
  deps.getInput.mockImplementation((name) => inputs[name] ?? '');
  deps.resolveVersion.mockResolvedValue(result.version);
  deps.installScope.mockResolvedValue(result);
});

it('installs latest and reports the executable without requesting OIDC', async () => {
  await run(deps);
  expect(deps.resolveVersion).toHaveBeenCalledWith('latest', { token: 'github-token' });
  expect(deps.installScope).toHaveBeenCalledWith({ version: '0.3.0', info: deps.info });
  expect(deps.authenticateOidc).not.toHaveBeenCalled();
  expect(deps.warning).not.toHaveBeenCalled();
  expect(deps.setOutput.mock.calls).toEqual([
    ['version', '0.3.0'], ['scope-path', '/tools/scope'], ['authenticated', 'false'],
  ]);
});

it.each(['', 'https://control.example.test'])('authenticates the workspace after installing the CLI', async (audience) => {
  inputs.version = ' 0.3.x ';
  inputs['workspace-id'] = ' workspace ';
  inputs.audience = ` ${audience} `;
  await run(deps);
  expect(deps.resolveVersion).toHaveBeenCalledWith('0.3.x', { token: 'github-token' });
  expect(deps.installScope).toHaveBeenCalledBefore(deps.authenticateOidc);
  expect(deps.authenticateOidc).toHaveBeenCalledWith({ workspaceId: 'workspace', audience: audience || DEFAULT_AUDIENCE });
  expect(deps.setOutput.mock.calls).toEqual([
    ['version', '0.3.0'], ['scope-path', '/tools/scope'], ['authenticated', 'true'],
  ]);
});

it('warns when a custom audience has no workspace', async () => {
  inputs.audience = 'https://control.example.test';
  await run(deps);
  expect(deps.warning).toHaveBeenCalledWith(expect.stringMatching(/audience.*workspace-id/));
  expect(deps.authenticateOidc).not.toHaveBeenCalled();
  expect(deps.setOutput).toHaveBeenCalledWith('authenticated', 'false');
});

it.each(['resolveVersion', 'installScope', 'authenticateOidc'] as const)('reports %s failure without including the token', async (failure) => {
  inputs['workspace-id'] = 'workspace';
  deps[failure].mockRejectedValue(new Error('Request failed with github-token'));
  await run(deps);
  expect(deps.setFailed).toHaveBeenCalledWith('Request failed with ***');
  expect(deps.setOutput).not.toHaveBeenCalled();
});
