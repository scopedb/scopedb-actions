# Setup ScopeDB CLI

Use `scopedb/setup-scope@v1` to install the `scope` CLI on Linux, macOS, and Windows runners with AMD64 or ARM64 processors. Pass a workspace ID to authenticate ScopeDB data commands with the job’s GitHub OpenID Connect (OIDC) token.

## Quick start

### Plan a catalog change with OIDC

Set the `SCOPEDB_WORKSPACE_ID` configuration variable in the GitHub `production` environment. In the ScopeDB Console, a workspace owner must create an OIDC trust policy whose subject matches the job’s actual `sub` claim (either `repo:OWNER/REPO:environment:production` or, for newer GitHub.com repositories with immutable ID claims, the `repository_owner_id:...:repository_id:...:environment:production` form; use the Console’s subject builder to match your repository). The checkout supplies the repository’s `catalog.yaml`.

```yaml
name: Plan catalog
on: workflow_dispatch

jobs:
  plan:
    runs-on: ubuntu-24.04
    environment: production
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: scopedb/setup-scope@v1
        with:
          workspace-id: ${{ vars.SCOPEDB_WORKSPACE_ID }}
      - run: scope catalog plan --file catalog.yaml --format json > plan.json
```

### Install only

Omit `workspace-id` to install the CLI. This job needs no OIDC permission.

```yaml
jobs:
  version:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - uses: scopedb/setup-scope@v1
      - run: scope version
```

### Pin a version or follow a minor release

Pin an exact version for repeatable installs.

```yaml
- uses: scopedb/setup-scope@v1
  with:
    version: '0.3.0'
```

Use a range to select the highest stable patch in a minor series.

```yaml
- uses: scopedb/setup-scope@v1
  with:
    version: '0.3.x'
```

## Inputs

| Input          | Default                         | Description                                                                                              |
| -------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `version`      | `latest`                        | Latest stable release, exact version (`v0.3.0`, `0.4.0-rc.1`), or stable semver range (`0.3`, `^0.3.0`). |
| `workspace-id` | Empty                           | Workspace to authenticate against. Leave empty to only install the CLI.                                  |
| `audience`     | `https://control.scopedb.cloud` | Control-plane origin to request as the OIDC token audience.                                              |
| `token`        | `github.token` on `github.com`, else empty | GitHub token for release API lookups. An exact CLI version skips the lookup. |

Versions with SemVer build metadata such as `1.2.3+build.1` are unsupported because the runner tool cache discards the build suffix. Range lookups skip releases with build metadata.

## Outputs

Give the setup step an `id` (for example `setup`) to read its outputs in later steps, such as `${{ steps.setup.outputs.version }}`.

| Output          | Description                                                       |
| --------------- | ----------------------------------------------------------------- |
| `version`       | Resolved CLI version without a leading `v`, such as `0.3.0`.      |
| `scope-path`    | Absolute path to the installed `scope` or `scope.exe`.            |
| `authenticated` | `'true'` if the action exported OIDC credentials, else `'false'`. |

## Migration from `scopedb/login-action@v1`

Change the login step’s `uses` to `scopedb/setup-scope@v1` and remove any separate CLI install step. Keep the same `workspace-id`, `audience`, job environment, and `id-token: write` permission. If the old installation pinned a CLI version, move that pin into `version`.

Subsequent steps receive the same `SCOPEDB_OIDC_TOKEN` and `SCOPEDB_WORKSPACE_ID` environment variables. The existing workspace trust policy continues to apply.

## Security

On a cache miss, the action downloads the archive and `checksums.txt` from the same [ScopeDB CLI release](https://github.com/scopedb/scopedb-cli/releases). It checks the archive’s SHA-256 digest before extraction. A missing entry or mismatched digest fails the step. A cache hit reuses the installed executable, so keep the runner’s tool cache writable only by trusted jobs.

The GitHub release lookup token is sent only to GitHub’s API. Public release assets are downloaded without credentials.

During OIDC login, the action masks the GitHub ID token before exporting it to subsequent steps. Each `scope query`, `scope catalog`, or `scope doctor` invocation exchanges the token for a short-lived workspace credential. OIDC sign-in requires ScopeDB CLI `0.3.0` or newer and a runner account without a stored ScopeDB login: on self-hosted runners, an existing stored login takes precedence over exported OIDC credentials and would run commands against that login’s selected workspace instead.
