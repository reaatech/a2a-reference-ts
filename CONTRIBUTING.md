# Contributing to a2a-reference-ts

## Development Setup

Use Node.js 22.19 or newer and pnpm 12.29.0. The workspace uses TypeScript 6 and Zod 4.

```bash
# Install the workspace package manager if you don't have it
npm install -g pnpm@12.29.0

# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Lint and format
pnpm lint
pnpm lint:fix
```

## Monorepo Structure

This repo uses pnpm workspaces with Turborepo for task orchestration.

## Conventional Commits

We use [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation only
- `refactor:` code change that neither fixes a bug nor adds a feature
- `test:` adding or correcting tests
- `chore:` build process or auxiliary tool changes

## Pull Request Process

1. Fork the repo and create a feature branch
2. Make your changes with tests
3. Ensure `pnpm lint`, `pnpm typecheck`, and `pnpm test` pass
4. Update relevant documentation
5. Open a PR with a clear description

## Releasing

For a user-facing package change, run `pnpm changeset` and include the generated changeset in the PR. Do not run `pnpm version-packages` or `pnpm release` as part of a normal feature PR.

Maintainers manually dispatch the release workflow from the default branch. It validates changesets and runs linting, type checking, tests, dependency auditing, and builds. When changesets are pending, the Changesets action opens a release PR with updated versions and changelogs. After reviewing and merging that PR, dispatch the workflow again to publish the packages to npm.

Publishing uses tokenless npm Trusted Publishing on GitHub-hosted runners. The release job uses GitHub OIDC and pnpm, with provenance enabled through `PNPM_CONFIG_PROVENANCE=true`; no long-lived npm token is stored in the repository. Each package's trusted publisher must specify repository `reaatech/a2a-reference-ts`, workflow `release.yml`, and a blank environment. Maintainers configure direct publishing for each existing package with:

```bash
npm trust github <package> --repo reaatech/a2a-reference-ts --file release.yml --allow-publish
```

Changesets invokes `pnpm release`, which builds the workspace and publishes through pnpm. Maintainers can run `pnpm version-packages` and `pnpm release` locally only when performing an intentional release outside that workflow.
