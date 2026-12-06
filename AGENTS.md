# A guide for AI agents working on this project

If not in your context then read README.md.

This is a public AGENTS.md file which is bound to our repository. Treat this as what most agents should need to know, but which shouldn't clutter the README.md. Feel free to improve the contents of this file if something useful or important is missing. But keep work logs, research, discoveries and most other documentation tidy under our docs folder.

LOCAL-AGENTS.md is private and workspace / environment specific, you and your human supervisor can keep personalized instructions and local knowledge there.

To maintain an overview over the work you and others have done we maintain a docs/work-log directory with YYYY-MM-DD-HH-MM.md (Zulu time) files documenting summaries of what the human wanted us to work on and what we did.

Serve both versions from the same web-root. Keep browser imports and asset URLs relative so the games also work under the repository prefix on GitHub Pages. Keep modules used by both versions in `web-root/shared/` and keep Node tests under `tests/`. From the repository root, run `npm ci` and `node --test` to check both versions.
