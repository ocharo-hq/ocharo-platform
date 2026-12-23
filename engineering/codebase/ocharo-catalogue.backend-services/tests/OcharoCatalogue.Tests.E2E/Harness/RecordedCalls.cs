using System.Collections.Concurrent;
using System.Reflection;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Passes every call on to the real service and records its name.</summary>
public class RecordedCalls : DispatchProxy
{
    private object target = null!;
    private ConcurrentQueue<string> names = null!;

    /// <summary>Wraps <paramref name="service"/>; <paramref name="calls"/> receives the name of each call.</summary>
    public static T Of<T>(T service, ConcurrentQueue<string> calls) where T : class
    {
        var proxy = Create<T, RecordedCalls>();
        var recorder = (RecordedCalls)(object)proxy;
        recorder.target = service;
        recorder.names = calls;
        return proxy;
    }

    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
    {
        names.Enqueue(targetMethod!.Name);
        return targetMethod.Invoke(target, args);
    }
}
