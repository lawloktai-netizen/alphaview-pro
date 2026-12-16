# AlphaView / Ricky's Investment sync notes

## Holdings are no longer published (from 2026-12-16)

Ricky confirmed on 2026-12-16 that the private holdings version works, and that public holdings should be removed.

- Do not commit or publish `holdings.json`, `data/snap_a7f3e9c2.json`, or any other holdings snapshot to this public repo.
- The public homepage is a tools index only. It does not load holdings.
- Keep the latest complete snapshot off the public site, at `/workspace/private-holdings/holdings.json`.
- After each successful sync with both Futu and IBKR, email the complete holdings JSON to `rickylaw@muse.ai` only, directly, with no draft. Filename like `holdings_YYYY-MM-DD_HHMM.json`.
- If one broker fails, or the snapshot is partial, do not email it.
- Do not email the old PDF holdings report.
- Do not rewrite git history unless Ricky asks. Older commits can still contain previous holdings files.

## Live broker pull

The static GitHub Pages site cannot call Futu/IBKR. A live pull is started by saying「同步」in the Publish To Web chat, or by the weekday morning and after-close routines.
