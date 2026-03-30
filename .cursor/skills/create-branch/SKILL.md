---
name: create-branch
description: Create Branch
disable-model-invocation: true
---

# Create Branch

Args: `base` (default: `staging`), `name` (required, e.g. `feat/PPD-####-description`)
Usage: `/create-branch base:main name:feat/PPD-1234-description`

1. **Sync**: `git fetch origin && git checkout {base} && git pull origin {base}`
2. **Create**: `git checkout -b {name}`
3. **Output**: Confirm `{name}` created from `{base}`
