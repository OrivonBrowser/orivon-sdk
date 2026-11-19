# Changelog

All notable changes to this repository are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The repository skeleton: an npm workspace of four packages (`@orivon/contracts`,
  `@orivon/standards`, `@orivon/integration`, `@orivon/sdk`) with one shared version, strict
  TypeScript run directly by Node 22.18 or newer, and a test runner.
- Licences: the Business Source License 1.1 for the repository, and the MIT licence for the three
  libraries and the templates a developer takes into a project.
- Five guards, each with a test that shows it failing: `check:size`, `check:comments`,
  `check:no-secrets`, `check:public-words` and `check:version`; `npm run check` runs them in turn.
- CI that runs the typecheck, the tests and each guard as a step of its own.
