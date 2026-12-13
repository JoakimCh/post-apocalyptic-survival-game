# WebGPU progress

[Game design](living-wasteland.md) · [Work logs](work-log/) · [Engineering notes](next-work-runs.md) · [Agent instructions](../AGENTS.md)

The latest explicit request comes first. On “Continue”, use the work item below. The phase link opens the detailed checklist. Search for the permanent ID to find its notes.

<!-- progress:start -->

**Work next** — 🚧 [**M012**](checklists/miscellaneous.md) Continue with configurable settled regions and shared world history.

**Main phase** — [1 · Persistent inhabitants](checklists/01-persistent-inhabitants.md)

**Main resume point** — ⬜ [**1.1.3**](checklists/01-persistent-inhabitants.md) Give founding farmers stable personal IDs and generated names independent of their current job or home.

**Queues** — [Miscellaneous priorities](checklists/miscellaneous.md) (2 open) · [Known issues and verification](checklists/known-issues.md) (4 open) · [Ideas for later](checklists/backlog.md) (6 open)

## Roadmap

**16 of 105** main checkpoints verified. Each checkpoint counts once regardless of effort.

| Phase | Verified | Awaiting checks | First unfinished |
| --- | ---: | ---: | --- |
| [0 · Design consolidation](checklists/00-design.md) | 4/4 | 0 | ✅ Complete |
| [1 · Persistent inhabitants](checklists/01-persistent-inhabitants.md) | 7/23 | 0 | ⬜ 1.1.3 |
| [2 · Economy and businesses](checklists/02-economy.md) | 2/13 | 0 | ⬜ 2.1.3 |
| [3 · Living communities](checklists/03-communities.md) | 0/10 | 0 | ⬜ 3.1.1 |
| [4 · Jobs and radio](checklists/04-jobs-and-radio.md) | 0/11 | 0 | ⬜ 4.1.1 |
| [5 · Energy and transport](checklists/05-energy-and-transport.md) | 2/12 | 0 | ⬜ 5.1.2 |
| [6 · Factions and consequences](checklists/06-factions.md) | 0/9 | 0 | ⬜ 6.1.1 |
| [7 · Underground exploration](checklists/07-underground.md) | 1/9 | 0 | ⬜ 7.1.2 |
| [8 · Vault communities](checklists/08-vaults.md) | 0/6 | 0 | ⬜ 8.1.1 |
| [9 · Long-term evolution](checklists/09-long-term-evolution.md) | 0/8 | 0 | ⬜ 9.1.1 |

<!-- progress:end -->

## Handoff

The [WebGPU world library](work-log/2026-12-13-19-52.md) now saves named slots and creation choices. [Backups and transfer](work-log/2026-12-13-19-58.md) now cover all five progress sections. [Library cards](work-log/2026-12-13-20-00.md) are complete. Next verify the five-state layout before adding configurable regions. [M010](checklists/miscellaneous.md) awaits physical-device testing. See the [browser results](work-log/2026-12-13-16-39.md) for the simulated checks and remaining gaps. The main checkpoint above is preserved for when roadmap work resumes.

The next playable milestone is one interrupted workday that survives leaving town, saving and returning. [Farmers today](work-log/2026-12-13-14-51.md) reconstruct their routines from time. Their plot keys identify homes, so residents still need separate identities.

## Updating the tracker

Edit the checklist, then run `npm run progress` at the repository root. Run `npm run progress:check` to validate the saved dashboard and checklist links without writing. Only the marked section above is generated. Update the handoff when the milestone changes.

| Mark | Meaning |
| --- | --- |
| ⬜ | Pending |
| 🚧 | In progress. Keep one main checkpoint active through interruptions. |
| 🧪 | Implemented, awaiting a stated verification step |
| ✅ | Verified within the stated scope. Use a checked box and cite evidence. |
| ⚠️ | Incomplete or failing. Explain the remaining work. |
| ⛔ | Blocked. Identify the dependency and how to resume. |
| ⏸️ | Deliberately deferred |

Use a single line such as `- [ ] 🚧 **1.1.3** Give farmers permanent identities.` Add indented notes for the next action, evidence and remaining checks. On completion change the prefix to `- [x] ✅`. Keep IDs stable. Use phase.section.item for roadmap rows and M, I or B plus three or more digits for priorities, issues or ideas.

Order miscellaneous rows by urgency. An open actionable priority preempts the main task. Preserve the main task's exact next step under its row. When priorities clear, return to the active main ID or the first actionable item in the earliest unfinished phase. Pending, in-progress and incomplete items are actionable. Review blocked, deferred and unverified work before moving to another phase. Issues and ideas need explicit promotion to interrupt the plan.

Historical M entries document earlier requests. They do not add to the main counts. Automated evidence covers only the named behavior. Device and multiplayer checks remain separately visible.
