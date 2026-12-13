# Jobs and emergent stories

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** Generated homes, shops, farms, route planning and inventory provide places and items. The farmer's work animation currently produces no sellable harvest.

**Agreed direction.** A job has an employer with a reason to ask, something the player can change and consequences if circumstances change first. Residents can solve problems themselves.

## Generate offers from needs

| Situation | Work | How to see the result |
|---|---|---|
| A cook cannot source vegetables | Bring produce from a farm | Street meals return to the menu |
| A station runs low | Transport fuel from a depot | Fuel becomes available at the pumps |
| A driver is stranded | Bring a can or arrange recovery | The driver continues their trip |
| A courier or adult resident is missing | Ask contacts, locate them and offer assistance | Family hears the outcome and changes plans |
| A water pump fails | Find parts or bring a mechanic | Farms and public taps recover |
| A merchant has surplus goods | Locate a buyer and arrange carriage | Both inventories and prices change |
| Homes are damaged | Bring materials or fund reconstruction | Residents move back in |
| Neighboring groups disagree | Carry messages or arrange a meeting | A trade agreement may reopen a route |
| A mine or vault is rediscovered | Recover salvage or arrange contact | A workshop gets parts or a community gains trading partners |

## Proposed contract rules

Show the issuer, purpose, pickup, destination, required goods or service, deadline, compensation, vehicle terms and known regional trouble. Estimate the trip from real routes. The same offer can appear in conversation, on a board and by [radio](events-and-radio.md). Tracking pins it without reserving work.

Acceptance commits available goods, compensation and any loan vehicle. Recheck availability at pickup. A useful cargo job can be offered only when the supplier has goods and the receiver has room or a confirmed handoff. For player-sourced orders, clearly state that the player supplies the goods. No merchant pays twice for the same receipt.

## Fuel hauling as a profession

Begin with a few cans for a farm. A reliable driver may earn contracts to replenish a roadside station, restore a generator, collect supplies from an oil settlement or serve several customers with a company truck. Keep the cargo separate from the truck's running fuel. Show remaining load and receipts per stop. State where to return the truck and who supplies its starting fuel.

A journey can pass peacefully, be delayed by an unavailable vehicle or be interrupted by regional raider activity. Do not force an encounter because the player accepted. The dispatcher can issue an update. The driver can continue, seek assistance or return what remains.

For a contract worth 100 currency units for 50 liters, 30 accepted liters earn 60 units. The remaining 20 stay assigned until delivered, returned or recorded as lost. Settle cumulative amounts to avoid rounding exploits. If another helper resolves the shortage, close unclaimed offers. Honor accepted loads at the promised destination or offer a paid diversion or return without blame. Record unavoidable losses separately from intentional breach.

## People remember

Use short contextual conversations about needs, past favors and recent events. Offer questions about who last saw a missing person or where an order came from. Mark uncertain information as hearsay. A rescued traveler can later recommend a driver or open a shop elsewhere. Build stories from [resident memories](survivor-simulation.md) and [local reputation](reputation-and-law.md).

**Checks.** Test two players accepting one offer, a full vehicle, interrupted pickup, partial payment, an absent issuer, rejection before acceptance, another carrier finishing first, return of a borrowed vehicle, reload after payment and an overdue job. Reconcile [stock](economy-and-trade.md), money, vehicle custody and standing after each outcome.

**Later.** Recurring freight routes, passenger work, postal deliveries and player-run transport businesses.
