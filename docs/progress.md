# WebGPU progress

[Game design](living-wasteland.md) · [Work logs](work-log/) · [Engineering notes](next-work-runs.md) · [Agent instructions](../AGENTS.md)

The latest explicit request comes first. On “Continue”, use the work item below. The phase link opens the detailed checklist. Search for the permanent ID to find its notes.

<!-- progress:start -->

**Work next** — 🚧 [**M016**](checklists/miscellaneous.md) Finish the standalone 2D world simulator before game integration. Follow the simulator checklist.

**Main phase** — [1 · Persistent inhabitants](checklists/01-persistent-inhabitants.md)

**Main resume point** — ⬜ [**1.1.3**](checklists/01-persistent-inhabitants.md) Give founding farmers stable personal IDs and generated names independent of their current job or home.

**Queues** — [Miscellaneous priorities](checklists/miscellaneous.md) (3 open) · [Known issues and verification](checklists/known-issues.md) (4 open) · [Ideas for later](checklists/backlog.md) (6 open)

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

**M016 takes priority.** Read the [simulator vision](../web-root/world-simulator/VISION.md) and [plan](../web-root/world-simulator/README.md), then open the [simulator checklist](../web-root/world-simulator/CHECKLIST.md) for done, active and next work. The [first journey](work-log/2026-12-20-12-29.md) runs in the standalone page. [Mid-trip saves and replay](work-log/2026-12-20-12-45.md) are verified for that journey. [Generated communities and searchable sites](work-log/2026-12-20-13-02.md) are verified for the first small town and outlying farm. S06 has [saved profiles and first morning plans](work-log/2026-12-20-13-19.md). [Independent residents](work-log/2026-12-20-17-18.md) now work, eat, sleep and visit across multiple days. [Family requests](work-log/2026-12-20-17-38.md) now compete with work and hunger. [Regional creation](work-log/2026-12-20-18-04.md) now opens by default, with cross-state work and separate local reserves. [Frontier sites](work-log/2026-12-20-18-36.md) include underground branches, fuel routes, raider camps and pack ranges. [Site variations](work-log/2026-12-20-18-45.md) add vault societies, mine habitats and raider groups to the blueprint. Use [research worlds](../web-root/world-simulator/RESEARCH-WORLDS.md) for named comparisons. [Activity decisions](work-log/2026-12-21-16-40.md) expose priorities, rejected options, odds and draws. [Mosaic detours and food markets](work-log/2026-12-21-18-06.md) connect farmers, traders, cooks and customers. [S09 travelers](work-log/2026-12-21-18-23.md) can compete for the last meal, travel, barter and rent a room. [S10 market witnesses](work-log/2026-12-21-19-31.md) distinguish hearing, sight and identification. [S10A–F living wilderness](work-log/2026-12-21-22-35.md) adds terrain, household driving, off-grid sites, foraging and moving wildlife. [S11 public safety](../web-root/world-simulator/README.md#public-safety) adds personal protection, local justice and eight studies. Further S11 work is deferred. [S12 passenger trains](../web-root/world-simulator/README.md#passenger-trains) connect commuters to work. [Freight, power and delivery work](work-log/2026-12-22-11-39.md) connect trains, pump stock, town services and paid contracts. [Rail mechanics and trail transfers](work-log/2026-12-22-12-01.md) now depend on road access. [Depot fuel and road relief](work-log/2026-12-22-12-13.md) connect train departures to town stock. [Damage and platform transfers](work-log/2026-12-22-13-34.md) cover stranded commuters and remote car recovery. [Staggered pickups](work-log/2026-12-22-19-06.md) cover missed connections. [Delivery refusals](work-log/2026-12-22-19-10.md) use personal reports of danger. [Callbacks and oil field repairs](work-log/2026-12-22-20-19.md) connect station wages to completed work. [Camp councils](work-log/2026-12-22-20-39.md) connect votes, supplies, raids and first aid. [Pack encounters](work-log/2026-12-22-20-56.md) compare withdrawal, injury and safe passage. Next connect mine rooms and shafts. Counts above cover the WebGPU roadmap separately.

M012 pauses at 1.3.8 after [library cards](work-log/2026-12-13-20-00.md). At integration compare the Classic five-state layout with the simulator blueprint before scaling railways, then check shared history at 1.3.9. Keep 1.1.3 for resident integration and M010 for device checks.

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
