---
name: pr
description: Create Pull Request
disable-model-invocation: true
---

# Create Pull Request

1. **Analyze**: `git diff` staged/unstaged changes.
2. **Stage**: If there are no files already staged, review unstaged changes and stage only intended files (prefer `git add -p` or `git add <specific-files>` over `git add .`).
3. **Commit**: Use Conventional Commits: `PPD-#### <type>: <description>`.
   - **Ticket**: Parse `PPD-####` from current branch.
   - **Types**: `feat` (new feature), `fix` (bug), `refactor` (code change), `docs`, `style`, `test`, `chore`.
4. **Sync**: `git commit -m "<msg>"` and `git push -u origin $(git branch --show-current)`.
5. **PR**: Execute:
   `gh pr create --base ${1:staging} --title "<title>" --assignee "@me" --reviewer "Pronto-Pilates/engineering" --body "Addresses [PPD-####](https://prontopilates.atlassian.net/browse/PPD-####)\n\n### Changes\n- <bulleted_summary>"`
   - **`--title` (required)**: The GitHub CLI does not infer a title; it must be set explicitly. Use the same subject line as the commit message from step 4 (including `PPD-####` when the branch provides it).
   - **Replace**: `PPD-####` with the ticket number found in step 3 (if the branch has no ticket prefix, omit the Jira sentence or ask the author for the ticket).
   - **Summary**: Provide a concise bulleted list of technical changes based on step 1.
6. **Output**: Return the PR URL.
