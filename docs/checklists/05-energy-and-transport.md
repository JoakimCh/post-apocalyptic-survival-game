# 5 · Energy and transport

[Dashboard](../progress.md) · [Fuel chain](../fuel-and-energy.md) · [Vehicles](../vehicles-and-transport.md) · [Delivery terms](../jobs-and-stories.md)

## 5.1 Industry and power

- [x] ✅ **5.1.1** Select local lights according to night and proximity. [Tests](../../tests/webgpu/settlements.test.js) cover visual lighting only.
- [ ] ⬜ **5.1.2** Generate working and derelict pumpjacks, worker housing, processing works and connected depots.
- [ ] ⬜ **5.1.3** Convert crude into usable supplies. Replace initial wholesale receipts with production and real shipments.
- [ ] ⬜ **5.1.4** Forecast shortages, ration station stock and prioritize clinic, water, refrigeration, workplaces and lighting.
- [ ] ⬜ **5.1.5** Restore services on receipt and staff availability. Reconcile reserves and actual illumination through a partial delivery.

## 5.2 Vehicles and freight

- [x] ✅ **5.2.1** Render existing player vehicle variants with automatic headlight behavior. [Models](../../tests/webgpu/car-model.test.js) · [Lighting tests](../../tests/webgpu/travel-light.test.js)
- [ ] ⬜ **5.2.2** Assign rare owned sedans, wagons, vans, pickups, utility vehicles, trucks and buggies with condition, wear and capacity.
- [ ] ⬜ **5.2.3** Schedule NPC loading, boarding, regional driving, local collision, parking and unloading. [Existing routes](../../web-root/shared/road-navigation.js)
- [ ] ⬜ **5.2.4** Preserve vehicle identity, trunk and progress across distance changes. Compare fuel costs by load, terrain and driving.
- [ ] ⬜ **5.2.5** Offer can deliveries through multi-stop commercial runs. Separate borrowed truck, running fuel and entrusted cargo.
- [ ] ⬜ **5.2.6** Add staffed garage inspection, parts, quotes, work time, refurbishment and stranded vehicle recovery.

## 5.3 Playable check

- [ ] ⬜ **5.3.1** Trace one depot load to a town. Save halfway, reconnect, deliver part, restore a service, return the truck and account for all fuel and pay.
