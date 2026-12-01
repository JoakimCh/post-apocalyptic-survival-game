# World persistence and internal testing

## Agreed requirements
- Generate a new procedural world when desired.
- Save an existing generated world and revisit that same world, including its evolving simulation state as those systems are implemented.
- Early development is internal testing. Backwards compatibility with old saves or earlier generation algorithms is not required; incompatible test saves may be reset or regenerated.

## Proposed design
Use a world seed and generation parameters to reproduce baseline content, with stable identifiers and separately persisted mutable state (world time, survivor state, inventories, interactions and environmental changes as applicable). Preserve enough information to reconstruct the same world within the supported generator version. Consider snapshots plus sparse changes instead of serializing every mesh or texture. Keep separate save slots or world identifiers for revisiting different worlds. A browser storage implementation such as IndexedDB is a candidate, not a settled choice.

Even without compatibility guarantees, record generator and save-format versions so incompatible saves can be detected and clearly reported rather than silently corrupted. Save cadence, export/import, storage limits and offline time progression remain open.

## Proposed tests
Verify reproducible generation, saving and reopening an unchanged world, restoring simulated time and modified state, creating an independent new world, and clear handling of obsolete internal test saves.
