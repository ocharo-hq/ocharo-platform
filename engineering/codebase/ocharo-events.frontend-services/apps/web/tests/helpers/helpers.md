# Helpers

_Last updated: 2026-12-23_

- `EventsApp`: `mountEvents` over the stubbed host and the mirrored Events routes, and `eventsRouter`.
- `EventsServer`: the same app over a server that keeps its state: revisions, stages and saved filters change with the
  writes, and a test may hold an answer back, refuse one, or move an event as a teammate would.
- `DeviceClassProvider`: a device class for a component mounted alone.
