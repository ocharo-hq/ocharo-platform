# Source

_Last updated: 2026-12-23_

The app's layers: `bootstrap/` composes `presentation/` over `application/`, which reads `integration/` and `domain/`.
Each layer is sliced into `events/`, `delivery/`, `reminders/` and what they share, `common/`; no slice imports another.
A slice opens a role folder (`hooks/`, `models/`, `pages/`) once two files share the role. ESLint enforces the
directions.
