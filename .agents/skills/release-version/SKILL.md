---
name: release-version
description: "Use when the user asks to release a version, cut a release, run the release pipeline, bump the project version, tag a release, or create/update release notes in `releases/<version>/README.md`. Trigger on phrases like 'release v1.0.1', 'make a release', 'commit all and release', 'split commits then release', or 'create release notes for 1.2.0', even if they do not explicitly say 'pipeline'."
---

# Release Version

Run a reliable release pipeline: prepare commits, validate the project, bump the version, write release notes, commit, and tag. The goal is a clean, reviewable release history where the tag, manifest version, and release notes all agree.

## Inputs

- **Version**: from the user's request, with or without a leading `v` (for example `v1.2.0`, `1.0.1`, `2.0.0-rc.1`). Normalize the folder/version to `X.Y.Z` without `v`; tag as `vX.Y.Z`.
- **Scope**: if the user asks for the full pipeline (for example "commit all, split commits, release v1.0.0"), run all steps. If they ask only for release notes or only a tag, do just that portion and report what was skipped.
- **If version is missing**: infer the next version from existing tags/SemVer only when the change type is unambiguous and the user asked for "the next release"; otherwise ask for the version before creating artifacts.

## Hard rules

- Never overwrite an existing tag, release folder, or version. If `v<version>` or `releases/<version>/` already exists, stop and ask whether to bump or edit.
- Never amend or run destructive git operations (`reset --hard`, force push, rebase of pushed history) unless the user explicitly requests it.
- Never claim tests passed without real command output. Report failures with the failing command and decide with the user whether to continue.
- Never commit secrets (.env, keys, tokens, credentials). Scan staged changes before committing.
- Do not push commits or tags unless the user explicitly asks.

## Pipeline

### 1. Inspect

Run and read:

```bash
git status --short
git log --oneline -10
git tag --sort=-version:refname | head -10
ls releases 2>/dev/null
```

Find the project manifest (`package.json`, `pyproject.toml`, `Cargo.toml`, etc.), the build/test command, and the previous released version. Note the current branch and whether the working tree has uncommitted changes.

### 2. Validate

Run the project's documented test command (for example `npm test`, `pytest`, `cargo test`). If no documented command exists, use the manifest's `test` script when present.

- If tests fail, capture the exact command and concise failure summary. Do not turn a failure into a pass. If the failure is unrelated/pre-existing or caused by ignored local data, state that evidence and proceed only if it is clearly safe; otherwise stop and ask.
- If the repository has no tests, say so in the final report.

### 3. Commit pending changes as logical commits

When the working tree has changes, split them into cohesive commits rather than one catch-all commit. Follow the repo's `git-commit` conventions when available:

- Stage selectively by concern (for example: cleanup/ignore rules, refactor/source, tests, build/packaging, license, docs, release notes). Never blindly `git add -A`.
- Use Conventional Commit messages: `type(scope): summary` in imperative lowercase, header ≤72 chars. Use `!` or `BREAKING CHANGE:` when applicable.
- Scan staged files for secrets before each commit.
- Verify the tree is clean after committing. If changes do not separate cleanly or hook failures occur, fix into a fresh commit — never `--no-verify` or amend.

If the tree is already clean, skip this step.

### 4. Bump the version

Validate the target version is SemVer (`MAJOR.MINOR.PATCH` with optional prerelease/build).

- If the manifest already has the target version, leave it unchanged.
- Otherwise update the manifest version exactly to the target and include it in the release commit.
- Do not regenerate lockfiles unless the manifest version is mirrored there by the project's tooling; follow the repo's existing convention.
- Confirm the previous tag is lower than the target according to SemVer; warn if it is not.

### 5. Write release notes

Create `releases/<version>/README.md` (create parent folders as needed). Use the target version without `v` in the folder path; use `v<version>` in the title and tag. Exact structure:

```markdown
# <Project name> v<version> — <Concise title>

**Release date:** YYYY-MM-DD

## Body

<2–4 sentence overview of the release.>

### Highlights

- <User-facing changes, grouped by added / changed / fixed / breaking>
- <Mention migration or upgrade notes when relevant>
```

Derive the body from commits since the previous tag (`git log <prev-tag>..HEAD --oneline`) plus the user's description. When the user supplies release text, preserve its intent and details instead of inventing claims. Keep notes factual and concise; omit empty sections. Use the current date for the release date.

### 6. Commit release artifacts

Commit the version bump and release notes with an appropriate message, for example:

- `chore(release): v<version>` when bumping the manifest
- `docs: add v<version> release notes` when only release notes are added

Follow any existing repo convention instead if present. Do not stage unrelated files.

### 7. Tag

Create an annotated tag on the release commit:

```bash
git tag -a v<version> -m "Release v<version>"
```

If the tag already exists, stop before creating it and report the conflict.

### 8. Verify and report

Run:

```bash
git status --short
git log --oneline --decorate -8
git show --stat --oneline v<version>
```

Confirm the working tree is clean, the tag points at the release commit, and `releases/<version>/README.md` exists.

Report back with:

- Commits created (hash + subject)
- Version and tag created
- Release notes path
- Test/validation result, including any failures or skipped checks
- Whether anything was left uncommitted or unpushed
