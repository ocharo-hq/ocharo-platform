# Tests

*Last updated: 2026-12-23*

Regression tests for the deployment tooling; the workflow's `Scripts` check runs them.

- `test_run_review.py` — local-review tests for `../run-review.py`; process, network and signal boundaries are mocked.
- `test_delivery.py` — the workflow's gates, the `verify` script against a stand-in `curl` and each image's commit.
