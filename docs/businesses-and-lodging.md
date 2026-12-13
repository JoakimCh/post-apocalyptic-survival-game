# Businesses and lodging

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The generator places storefronts, motels, diners, pumps and repurposed rooms. [Furniture](webgpu-furniture.md) supplies usable geometry. Current buildings lack commercial ownership, tenancy and staffed sales.

**Agreed direction.** A traveler can arrive hungry, find a meal, rent a real room, store belongings and wake to a changed town.

## Staff and premises

**Proposed.** Attach a business to a generated room or stall with an owner, staff roster, hours, till, stock and usable service points. Verify paths from the street to the counter and staff area. A small settlement can combine several services under one roof. Ruined or empty premises remain available for future occupants.

| Place | Daily routine and interruption |
|---|---|
| Station | Attendant opens pumps and counter. A dry station may still sell snacks and maps. |
| Street cart or diner | Cook buys local produce, prepares batches and serves workers at breaks. A sold-out vendor packs up or buys more. |
| General or specialist shop | Traders restock food, clothing, hardware, medicine, salvage or vehicle parts according to local supply. |
| Garage | A mechanic inspects vehicles, quotes for work and waits for unavailable parts. |
| Inn, motel or hotel | Staff assign rooms, store belongings and arrange cleaning before the next guest. |
| Clinic or water store | Staff provide care or water as resources permit. A shortage creates work for couriers. |
| Freight depot or town hall | Dispatchers and officials post needs, receive deliveries and publish local updates. |

Show why a service is unavailable and when to try again if known. A substitute can cover a shift. A shop whose owner moves away can be taken over with recorded stock and obligations.

## Renting a room

1. Quote an actual vacant, reachable room, nightly price, checkout time, bed, private locker, access and extras such as meals, lighting or water. Exclude homes, damaged rooms and repurposed clinic space. NPC guests use the same reservations.
2. On payment reserve the room for that guest until checkout. Assign its bed and locker. Persist contents by tenancy so the next guest never inherits them.
3. Allow renewal before expiry when the next period is free. Rest restores fatigue. In solo advance the simulation through scheduled changes to wake time. Show deadlines and checkout before confirming. In [multiplayer](multiplayer-plan.md) individual rest leaves the shared clock running normally unless everyone agrees to skip.
4. At expiry end access and transfer remaining items once to named, owner-only storage at reception. Explain free collection at booking and mark it in the journal. If the premises close, transfer custody to the settlement's public collection point and record the move. Keep a reachable collection point even when unstaffed.

**Checks.** Fill the last room concurrently, reopen at night, renew, sleep past a contract deadline, leave through checkout, return after another guest has moved in and recover every item once. Verify a closed counter cannot sell goods and an unstaffed cart never produces meals.

**Later.** Seasonal markets, social venues, home rental, property ownership and running a business.
