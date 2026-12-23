# Brand

*Last updated: 2026-12-23*

The PostgreSQL repositories, one per table group, the entity configurations, and the rule that turns a write lost to a
concurrent one into a conflict. An appearance's status is stored as snake_case text.

`ex_appearances_scheduled_window` refuses a second scheduled appearance over the same days; two such writes at once may
also meet as a deadlock, and both answers are the same conflict.
