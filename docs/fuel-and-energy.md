# Fuel and energy

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** Mosaic generates fuel stops, some with a shop, motel or diner nearby. The shared inventory has a bulky fuel can. WebGPU's lamps follow the day cycle and building properties. A lit window currently says nothing about available fuel.

**Agreed direction.** A driver can earn a living keeping distant communities supplied. A delayed shipment should matter to people who have never owned a car.

## From pumpjack to customer

| Place | People and activity | Evidence of disruption |
|---|---|---|
| Oil field | Operators run shifts among old pumpjacks, pipes, tanks, offices, workshops and workers' housing. Some fields stand abandoned. | Silent machinery, idle shifts and maintenance requests |
| Processing works | Workers turn crude deliveries into usable fuel batches. Small regions may share one works. | Crude accumulates while finished stocks fall |
| Depot | Dispatchers assign orders, cargo and vehicles. | A growing queue of unfilled orders |
| Station | An attendant sells available liters into tanks and cans. | Rationing, changed prices or a dry sign |
| Community | Operators allocate reserves to generators, farms, industry and public services. | Reduced hours, interrupted refrigeration and dark streets |

**Proposed.** Place occasional industrial clusters on usable ground with road access and room for cargo vehicles. Validate connections to inhabited hubs. Keep remote sources discoverable by industrial silhouettes and local directions. Retain dry, disused sites with no staff. Start phase 2 with recorded opening reserves and scheduled wholesale deliveries. In phase 5 replace those wholesale receipts with actual regional production and transit. Never run both sources together.

Track crude separately from usable fuel. Finished fuel moves between a seller's stock, reserved orders, in-transit loads, receivers and consumption. A reservation reduces availability but leaves physical stock at its source until pickup. Only completed transfers count as receipts. The [economy](economy-and-trade.md) owns pricing and quantities. [Vehicles](vehicles-and-transport.md) own tank consumption.

## Who controls the oil?

Some fields belong to independent workers, others to settlements or trading organizations. A productive field may support a local militia with its own leadership, wages, vehicles and agreements. One protects dependable service across a region. Another favors its allies and imposes restrictive supply contracts. Workers can disagree with leadership. Generate these relationships through the [faction system](factions-and-raiders.md).

A dispatcher might offer a hauling contract, a settlement might ask for help negotiating access, and a mechanic might need parts. The player can build trust with one group without being accepted everywhere.

## Power under pressure

Forecast shortages from usable reserves, demand and credible arrivals. A delayed delivery can trigger an [appeal](events-and-radio.md) before reserves run out. Prioritize the clinic and water pumping, then refrigeration, work and homes, then public lighting. Local councils can vary priorities. Feed supplied services into working hours and the existing lighting system. Daylight still affects when lights are needed.

For example, a delivery covering only the clinic and water pump should leave the diner closed. The resident who runs it may go looking for paid work. When regular service returns, reopen at the next staffed shift and update the news.

**Checks.** Follow a batch across a save during transit. Delay it, divert another load, deliver both and account for every unit. Verify a dry station cannot sell from a promised arrival. Compare visible power, actual business operation and reserves with a player present and absent.

**Later.** Regional grids, restored infrastructure and limited renewable generation can give a town alternatives during shortages.
