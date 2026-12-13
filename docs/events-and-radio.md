# Events and radio

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The generator can place radio masts and the furniture system includes radios. The game clock, map and party connections provide foundations. Calls, regional broadcasts and evolving incidents are proposed gameplay.

**Agreed direction.** People the player has helped can ask for help again. Give advance notice occasionally, leave time to respond and let the player drive on in peace.

## A call from someone you know

> **Copperwell garage • Mara**
>
> “We met when you brought those parts for the water pump. Our driver hasn't come back. Could you bring fuel from the depot before the clinic runs out?”
>
> About 8 game hours left · 12 km by road · Payment in currency and fuel<br>
> **Accept** · **Track** · **Decline**

This is an illustrative exchange. Select the actual caller, town, remembered favor, route, deadline and available payment at runtime. A caller who has left town cannot speak for the garage without a continuing relationship.

## Proposed event lifecycle

1. A system records a developing situation, its place, affected people, expected next change and available responses. Examples include a delayed shipment, impending raid, missing traveler, failing water supply or approaching dust storm.
2. Residents who know about it act. An employer looks for a replacement driver. Friends spread news. Someone with a radio may call a reliable contact.
3. Compare time left with pickup, mapped travel, handoff and a margin for response. Use game time, including the different night rate. If the trip cannot reasonably be made, send news or a later recovery opportunity.
4. The player may accept a [job](jobs-and-stories.md), follow developments without committing, decline or ignore it. Only acceptance creates an obligation. The event keeps its own clock.
5. Resolve from the current situation. A neighbor may help first. A delayed truck may arrive. A threat may pass. Record the outcome once, update open work and tell affected contacts what changed.
6. Carry consequences into future shifts, prices, relationships and stories. A missed emergency may leave a worthwhile reconstruction job.

Keep the event, messages and jobs distinct. Several towns can report one disruption. Each message references the same incident and the sender's knowledge at that time. A later correction preserves the original history. On reload, restore read status and commitments without replaying the original alert.

## Channels and player controls

| Channel | What it carries |
|---|---|
| Vehicle dashboard | Regional news and calls while powered by the vehicle |
| Portable radio | Personal calls and broadcasts on foot while batteries last |
| Fixed sets | Public reports at homes, shops, inns and community buildings |
| Regional stations and masts | Broadcasts, market notices, weather and infrastructure updates |
| Word of mouth | News travelers learned elsewhere, sometimes already out of date |

Use a brief unobtrusive caption and optional sound. Offer the full exchange in a readable journal with source, time, current status and optional map tracking. Provide filters for personal calls, emergencies and news plus mute. Never take steering input away to display a message.

Prioritize known contacts, urgent reachable needs and genuinely new developments. Coalesce duplicate reports, suppress repeat invitations after refusal and leave quiet intervals between unrelated appeals. Test frequency over a long drive. Muting keeps history. An unpowered receiver misses live traffic, with outstanding work discoverable later at a public set or notice board. Do not imply advance knowledge of an unreported event.

**Dependencies and checks.** Use [relationships](reputation-and-law.md), [persistent event time](world-persistence.md) and [host authority](multiplayer-plan.md). Test a friend versus a stranger, no receiver, low battery, muted audio, unreachable destinations, a call during driving, sleeping past a deadline, competing helpers and reconnecting halfway through a response. Declining carries no standing penalty. A resolved call must no longer offer its original job.

**Later.** Local presenters, optional voice recordings, music and an unfamiliar transmission from an isolated underground community.
