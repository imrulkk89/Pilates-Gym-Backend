---
name: push
description: Update Pull Request
disable-model-invocation: true
---

# Update Pull Request

1. **Analyze**: `git diff` staged/unstaged changes.
2. **Stage**: If there are no files already staged, review unstaged changes and stage only intended files (prefer `git add -p` or `git add <specific-files>` over `git add .`).
3. **Commit**: Use Conventional Commits: `PPD-#### <type>: <description>`.
   - **Ticket**: Parse `PPD-####` from current branch.
   - **Types**: `feat` (new feature), `fix` (bug), `refactor` (code change), `docs`, `style`, `test`, `chore`.
4. **Sync**: `git commit -m "<msg>"` and `git push`.
5. **Output**: Confirm push to existing PR.
