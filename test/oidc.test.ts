import { beforeEach, expect, it, vi } from 'vitest';
import { authenticateOidc } from '../src/oidc';

const env = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.test/job', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'job-token' };
const client = { getIDToken: vi.fn(), setSecret: vi.fn(), exportVariable: vi.fn() };
const workspaceId = '0123456789ab';
const audience = 'https://control.example.test';

beforeEach(() => vi.resetAllMocks());

it.each([{}, { ACTIONS_ID_TOKEN_REQUEST_URL: env.ACTIONS_ID_TOKEN_REQUEST_URL }, {
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
}])('requires both OIDC endpoint variables', async (env) => {
  await expect(authenticateOidc({ workspaceId, audience, env, client })).rejects.toThrow(
    "GitHub did not expose an OIDC token endpoint; grant the job 'permissions: id-token: write'.",
  );
  expect(client.getIDToken).not.toHaveBeenCalled();
});

it('masks the token before exporting it and the workspace to later steps', async () => {
  client.getIDToken.mockResolvedValue('issued-token');
  await authenticateOidc({ workspaceId, audience, env, client });
  expect(client.getIDToken).toHaveBeenCalledWith(audience);
  expect(client.setSecret).toHaveBeenCalledWith('issued-token');
  expect(client.setSecret).toHaveBeenCalledBefore(client.exportVariable);
  expect(client.exportVariable.mock.calls).toEqual([
    ['SCOPEDB_OIDC_TOKEN', 'issued-token'],
    ['SCOPEDB_WORKSPACE_ID', workspaceId],
  ]);
});

it.each(['', '  '])('rejects an empty token', async (token) => {
  client.getIDToken.mockResolvedValue(token);
  await expect(authenticateOidc({ workspaceId, audience, env, client })).rejects.toThrow(/did not return an OIDC token/);
  expect(client.exportVariable).not.toHaveBeenCalled();
});

it.each(['http://example.test/job', 'not-a-url'])('rejects non-HTTPS or invalid OIDC endpoints (%s)', async (url) => {
  await expect(authenticateOidc({
    workspaceId,
    audience,
    env: { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'job-token' },
    client,
  })).rejects.toThrow(/HTTPS|invalid OIDC/i);
  expect(client.getIDToken).not.toHaveBeenCalled();
});
