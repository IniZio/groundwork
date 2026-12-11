# The picture in a PR body

Every `## What changed` opens with a picture of how the changed parts relate, so a reviewer sees the shape before the details. The picture is a diagram, not a screenshot. "No screen changes" is no reason to skip it, and a screenshot under `## Verification` does not replace it. A fenced block shows one surface and does not replace it. Draw it with Projections, the only renderer, so every PR looks the same. Put it above the bullets and attach it like any other image. Images are free under the word limit.

`<newman-mode>` is the folder that holds this skill's `SKILL.md`. Nothing needs installing. The scripts fetch the pinned CLI on first use and check it, so call them and never a `projections` from the PATH.

| What changed | Draw it with |
| --- | --- |
| A surface an extractor reads, such as an OpenAPI file, a database schema, routes or CI jobs | `bun <newman-mode>/scripts/projections.ts compare` |
| Calls or data flow between parts, or a language with no extractor | `bun <newman-mode>/scripts/pr-diagram.ts` |
| One file, and its relations stayed the same | No picture. Put `<!-- no picture: <reason> -->` under the heading. Reviewers don't see it. The `pr-body` rule refuses it when the bullets link two or more files |

## From an extractor

`projections.ts extractor list` names them and `projections.ts extractor view <name>` prints a definition. If the repository has none for this surface, save it as `.projections/<id>.json`, list `.projections/` in `.git/info/exclude`, and run:

```bash
bun <newman-mode>/scripts/projections.ts compare <base>..<head> -p <id> --definition-revision working-tree --png change.png --scale 2
```

- Use the PR's base commit, `gh pr view <pr> --json baseRefOid`. After a rebase merge, `<merge>^1` holds all but the last commit, so the picture misses most of the PR.
- `No changes` on a real diff means the wrong range or the wrong view. It proves nothing. `go-public-api`, for one, skips `internal/` packages.
- A `note:` that the image cuts content off means a reviewer sees part of the change. Narrow it with `--entity <id>`.
- `--trust` runs the repository's own code. Pass it only for a repository you would build anyway.

## From your own description

Write the boxes and arrows in one file, then run `bun <newman-mode>/scripts/pr-diagram.ts change.json change.png --base <base>`.

```json
{
  "title": "Pictures in the PR comment",
  "boxes": [
    { "id": "post", "in": "answer", "kind": "function", "label": "Service.post", "change": "modified",
      "lines": { "does": ["put(section)", "pictures() then put(section)"] } },
    { "id": "pictures", "in": "answer", "kind": "function", "label": "pictures(task) map[path]url", "change": "added" }
  ],
  "arrows": [
    { "from": "post", "to": "pictures", "kind": "calls", "change": "added", "at": "internal/answer/service.go:137" }
  ]
}
```

- Every arrow needs `at`, the line that makes the relation. The script refuses a `calls` arrow whose line does not name the target, and prints every line it read. Read that list: for other kinds only you can tell whether the line fits.
- Parts that don't touch each other need no arrows. Pass `"arrows": []`, one box per changed part, with the old and new behaviour in `lines`.
- A modified box shows each `lines` entry struck through, then new. An added box shows only its label, so put the signature there.
- Draw the changed parts and only the neighbours they touch, about 10 boxes at most. A larger set collapses into one box that says how many.

## Either way

- Open the image before you attach it, and open the PR page after.
- Say in words what the picture shows, since colour alone fails some readers.
- Never publish a picture of a private repository outside the PR without the user's yes.
- Exit 3 means the CLI could not be fetched. Tell the user, and write `<!-- no picture: projections could not be fetched -->`. Don't draw it another way.
