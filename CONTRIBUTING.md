# Contributing

1. Set up the project with the [quick start](README.md#quick-start).
2. Branch from the current `main` as `<type>/<kebab-case>`, for example `feat/note-colors`.
3. Follow the conventions in [AGENTS.md](AGENTS.md#conventions). They hold for people and for coding agents.
4. Open a pull request into `main`. Keep it to one topic.

Commit subjects follow Conventional Commits: `<type>(<scope>): <what changed>`. Types are `feat`, `fix`, `docs`,
`chore`, `refactor`, `test`, `ci`, `perf`, `build` and `revert`. Mark a breaking change with `!`, as in `feat(auth)!: ...`.
CI refuses commit messages with `Co-authored-by` and `Signed-off-by` lines.

Before you push, run the checks of the projects you changed:

```bash
pnpm --filter @app/notes run lint
pnpm --filter @app/notes run typecheck
pnpm --filter @app/notes run test
pnpm format:check
```

CI runs the rest: integration tests, both images, browser tests, the chart, a secret scan and the dependency audit.

A change is ready when:

- a test fails without it;
- `.env.example` and `docs/configuration.md` list every new variable;
- the page in `docs/` and the spec in `openspec/specs/` match the new behaviour;
- a schema change comes with a migration that the previous release can live with, see
  [Deployment](docs/deployment.md#migrations-and-rollback).

Report security problems privately, see [SECURITY.md](SECURITY.md).
