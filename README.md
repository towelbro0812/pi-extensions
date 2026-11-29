# towel-pi

A personal Pi extension collection, organized as a modular monorepo.

One Git repository, independently usable extensions, and an explicit root manifest for installing the collection. No submodules, npm publishing, or unified settings dashboard.

## Extensions

| Extension | Command | Documentation |
|---|---|---|
| Approval | `/approval` | [Settings, safety rules, and model review](extensions/approval/README.md) |

A footer extension and custom themes can be added later. They are not included yet.

## Install

From this checkout, install the collection:

```bash
pi install .
```

Or install only Approval:

```bash
pi install ./extensions/approval
```

Choose one approach per environment: installing both the collection and a child package can load the same extension twice. Run `/reload` after installation or source changes.

After publishing this repository to GitHub, the collection can also be installed with `pi install git:github.com/<owner>/<repository>`. No npm publication is required.

Pi's package resource filters and `pi config` can narrow which extensions from the collection load. The root `package.json` lists the exact resources the collection exports.

## Layout

```text
towel-pi/
├── package.json                 Collection manifest and workspace test command
├── pnpm-workspace.yaml
└── extensions/
    └── approval/
        ├── package.json         Independent Pi package manifest
        ├── README.md
        ├── src/                 Runtime code; Pi loads TypeScript directly
        └── tests/               Offline regression tests
```

Only the repository root has Git history. Each extension owns its source, settings, documentation, tests, and slash command. Sharing a repository does not require sharing a settings screen.

## Development

Local installation points at this checkout; Pi does not copy it. Edit source and run `/reload`. No compilation or local dependency installation is needed for the current runtime code: Pi supplies its own extension APIs.

Pi-hosted packages belong in `peerDependencies`, not runtime `dependencies`. Workspace peer auto-installation is disabled so local package management does not create duplicate Pi runtimes.

To run all workspace tests, provide the absolute path to an installed `@earendil-works/pi-coding-agent` package:

```bash
pnpm test /absolute/path/to/node_modules/@earendil-works/pi-coding-agent
```

Alternatively set `PI_AGENT_PACKAGE` and run `pnpm test`. If the host package is already resolvable from the test module, the path is optional. Tests use mocked model requests and never execute their sample dangerous commands.

## Add an extension

1. Create `extensions/<name>/` with its own `package.json`, `src/index.ts`, README, and tests.
2. Declare its independent entry under its own `pi.extensions`.
3. Add that entry to the root `pi.extensions` if it should ship in the collection.
4. Keep its settings and command independent; do not import another extension's internals.
5. Coordinate shared UI through Pi APIs. Only one extension should own `setFooter()`; Approval currently owns the footer, so a future footer extension must coordinate that ownership before both are enabled.

A new dependency used at runtime must also be available when installing the root collection. Pi's Git installer installs root dependencies, not each nested manifest separately. Current Approval only uses Node built-ins and Pi-hosted APIs.

## Git workflow

Commit changes from this root, even when changing only one extension:

```bash
git add extensions/approval
git commit -m "fix(approval): improve review behavior"
```

Changing source does not require changing the collection manifest unless entry paths or runtime dependencies change. GitHub-installed users need a pushed commit and a package update; local installs only need `/reload`.
