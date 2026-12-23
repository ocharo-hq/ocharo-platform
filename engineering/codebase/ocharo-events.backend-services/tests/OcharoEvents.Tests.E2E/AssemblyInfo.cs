// The SDK's Serilog setup assigns the process-wide logger per host, so the test hosts run one at a time.
[assembly: CollectionBehavior(DisableTestParallelization = true)]
