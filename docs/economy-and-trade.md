# Economy and trade

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The game already has food, water, tools, fuel cans, portable storage, wreck loot and farm plots. The [inventory](inventory.md) holds actual items. Prices, production, money and merchants are planned.

**Agreed direction.** Food comes from somewhere. A market that sells its last bowl at midday needs ingredients and a cook before it can serve dinner. Even distant communities should feel the effects of missed deliveries.

## Production and consumption

| Supplier | Output | Demand |
|---|---|---|
| Farmers and livestock keepers | Vegetables, grain, seeds, milk, meat, hides | Households, cooks, markets and next season's planting |
| Water suppliers | Clean water | Residents, farms, travelers |
| Scavengers and miners | Scrap, minerals, valuables and parts | Garages, workshops, collectors |
| Oil fields and processing works | Crude and finished fuel | Depots, stations and generators |
| Mechanics and workshops | Restored parts and repairs | Drivers, public works and industry |
| Cooks | Meals | Residents and visitors |
| Merchants and couriers | Delivery of existing goods | Places with shortages |

**Proposed.** Each workplace has input stores, output storage, required labor and production periods. A farm harvest depends on actual planted area, water and work completed. A cook converts ingredients into a finite batch of meals. Workers earn wages from the business. Households consume or purchase provisions. Record imports, production, consumption, spoilage and losses separately. During absence, advance the same scheduled changes in batches up to the next interruption.

Start with squash, water and meals. A farmer sells six squash to a cook. The cook uses two for a batch. Four remain, even if the player leaves the area. A missing worker can delay the next batch. A merchant bringing more produce reduces the shortage only when the goods arrive.

## A fair exchange

1. Show the merchant's finite stock, purchasing funds and desired goods. Let either side combine goods and currency. Display quantities, condition, unit values, remaining balance and carrying space.
2. Base values on usual local demand and available stock relative to expected consumption. Adjust for transport cost, item condition, merchant preferences and [trust](reputation-and-law.md). Explain major factors in plain language. Maintain a buy/sell spread so immediate resale to the same shop cannot generate money.
3. Present a quote. At confirmation check ownership, funds, availability, agreed prices and resulting capacity on both sides. If anything changed, refresh and ask for a new confirmation. Move everything together or leave both sides unchanged.
4. Record one receipt. A seller without money can still barter. Reserved freight and another guest's belongings are unavailable for personal exchange.

**Checks.** Reconcile opening stock plus production and imports against closing stock, consumption, exports and losses. Verify freight is counted once, partial stacks fit, and dependent shops run out with and without nearby players. Simulate prolonged scarcity and recovery. Test concurrent purchases of the last item using the [shared world rules](multiplayer-plan.md).

**Later.** Seasonal production, livestock, credit extended by trusted merchants, market days and player-operated shops.
