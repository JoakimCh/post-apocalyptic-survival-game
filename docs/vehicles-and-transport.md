# Vehicles and transportation

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** WebGPU has drivable cars, trunks, wrecks, automatic lights and three player appearances sharing vehicle handling. Free Roam can leave a car behind. The shared road planner supports regional routes. Commercial traffic, vehicle fuel and functional garages are planned.

**Agreed direction.** Running cars are valuable. Most people walk. A vehicle on the horizon usually belongs to someone going somewhere.

## Fleet and movement

**Proposed.** Choose vehicles from occupation, owner means, terrain and trade demand. Generate age, paint, mismatched panels, visible wear, mechanical condition, cargo capacity and tank size. Keep aesthetic variation separate from condition that affects serviceability.

| Vehicle | Typical journey |
|---|---|
| Sedan or station wagon | A family visits relatives or a merchant goes to market |
| Pickup or van | Farm produce, workshop supplies or passengers |
| Utility truck | Infrastructure work and breakdown recovery |
| Dune buggy or off-road vehicle | Isolated homes, prospectors and mobile factions |
| Heavy truck or fuel carrier | Infrequent interregional freight |

A driver reserves a suitable vehicle, walks to it, loads goods, enters, follows a road route, parks in a viable space, unloads and resumes a personal schedule. Distinguish the registered owner, current driver and temporary borrower. Record cargo custody using [contracts](jobs-and-stories.md).

Use the regional graph for long journeys and connected local routes for entrances and parking. Distant vehicles progress by route distance and elapsed time. Nearby driving uses verified terrain and collisions. Transfer the same vehicle, progress, tank and cargo at the boundary. Wait for valid ground if unavailable. If a destination fills up, choose a legal alternative and walk the last stretch. Avoid endless circulation.

## Fuel and recovery

Show tank quantity, capacity, low-fuel warning and estimated range. Consume fuel for distance traveled, accounting for vehicle type, load, grade, surface and driving style. Apply comparable trip costs offscreen. Keep contractual cargo distinct. At a pump or can, show the actual amount that fits and the resulting cost. Debit only transferred liters.

A vehicle at empty coasts to a stop and stays parked with a map marker and intact trunk. The driver can walk, buy a can, arrange delivery or accept work to pay for recovery. Regrouping, reconnecting and recalling a car must preserve condition, fuel and cargo. Check that a new traveler can reach a supplier with the initial allowance on each seed.

## Garages

An inspection describes visible and functional issues. Quote the parts, labor, completion time and service interruption before acceptance. Reserve the vehicle and inputs, then update condition and appearance on completion. Parts shortages may lead to [jobs](jobs-and-stories.md). Offer refueling, refurbishment and transport of stranded cars.

**Checks.** Compare fuel costs across nearby and distant journeys, empty a tank mid-route, transfer part of a can, interrupt a repair, disconnect in a loan truck and revisit a parked car from another player's area. Verify each vehicle has one identity, one location and one trunk.

**Later.** Upgrades to storage, efficiency, lighting, suspension, cooling, rough-terrain capability and cosmetics. Explore public transport and hired rides.
