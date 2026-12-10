$ErrorActionPreference = 'Stop'

try {
    Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

public static class VaultDevProcessJob
{
    private const int BasicAccounting = 1;
    private const int ExtendedLimit = 9;
    private const uint KillOnClose = 0x2000;

    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimitInformation
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimitInformation
    {
        public BasicLimitInformation BasicLimitInformation;
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct BasicAccountingInformation
    {
        public long TotalUserTime, TotalKernelTime, ThisPeriodTotalUserTime, ThisPeriodTotalKernelTime;
        public uint TotalPageFaultCount, TotalProcesses, ActiveProcesses, TotalTerminatedProcesses;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int informationClass, ref ExtendedLimitInformation info, int size);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool TerminateJobObject(SafeFileHandle job, uint exitCode);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool QueryInformationJobObject(
        SafeFileHandle job, int informationClass, out BasicAccountingInformation info, int size, IntPtr returnLength);

    public static int Run()
    {
        using (var job = CreateJobObject(IntPtr.Zero, null))
        {
            if (job.IsInvalid) ThrowWin32Error("CreateJobObject");
            var limits = new ExtendedLimitInformation();
            // Descendants inherit the job. No breakaway flags are enabled and the job handle is not inheritable.
            limits.BasicLimitInformation.LimitFlags = KillOnClose;
            if (!SetInformationJobObject(job, ExtendedLimit, ref limits, Marshal.SizeOf(typeof(ExtendedLimitInformation))))
                ThrowWin32Error("SetInformationJobObject");

            var stop = Task.Factory.StartNew(() => Console.In.Read(), TaskCreationOptions.LongRunning);
            if (stop.IsCompleted) return 0;

            var startInfo = new ProcessStartInfo
            {
                FileName = Environment.GetEnvironmentVariable("VAULT_DEV_JOB_NODE"),
                Arguments = "\"" + Environment.GetEnvironmentVariable("VAULT_DEV_JOB_SCRIPT") + "\" --native-job",
                UseShellExecute = false,
                RedirectStandardInput = true,
                CreateNoWindow = true
            };
            // A Node preload can start processes before the gate code runs. Defer it to the real command.
            var nodeOptions = startInfo.EnvironmentVariables["NODE_OPTIONS"];
            startInfo.EnvironmentVariables.Remove("NODE_OPTIONS");
            if (nodeOptions == null) startInfo.EnvironmentVariables.Remove("VAULT_DEV_JOB_NODE_OPTIONS");
            else startInfo.EnvironmentVariables["VAULT_DEV_JOB_NODE_OPTIONS"] = nodeOptions;
            using (var worker = Process.Start(startInfo))
            {
                var attached = false;
                try
                {
                    // This worker cannot start Git Bash until the pipe receives the start token.
                    if (!AssignProcessToJobObject(job, worker.Handle)) ThrowWin32Error("AssignProcessToJobObject");
                    attached = true;
                    if (!stop.IsCompleted) worker.StandardInput.WriteLine("start");
                    worker.StandardInput.Close();
                    var workerExit = Task.Factory.StartNew(() => worker.WaitForExit(), TaskCreationOptions.LongRunning);
                    return Task.WaitAny(workerExit, stop) == 0 ? worker.ExitCode : 0;
                }
                finally
                {
                    if (attached)
                    {
                        if (!TerminateJobObject(job, 0)) ThrowWin32Error("TerminateJobObject");
                        WaitForEmptyJob(job);
                    }
                    else
                    {
                        // Failed enrollment sends EOF to the gate without authorizing any descendants.
                        worker.StandardInput.Close();
                        worker.WaitForExit();
                    }
                }
            }
        }
    }

    private static void WaitForEmptyJob(SafeFileHandle job)
    {
        var timeout = Stopwatch.StartNew();
        var size = Marshal.SizeOf(typeof(BasicAccountingInformation));
        BasicAccountingInformation info;
        do
        {
            if (!QueryInformationJobObject(job, BasicAccounting, out info, size, IntPtr.Zero))
                ThrowWin32Error("QueryInformationJobObject");
            if (info.ActiveProcesses == 0) return;
            if (timeout.ElapsedMilliseconds >= 5000)
                throw new TimeoutException("The development process job did not empty within five seconds.");
            Thread.Sleep(20);
        } while (true);
    }

    private static void ThrowWin32Error(string operation)
    {
        throw new InvalidOperationException(operation + " failed (Windows error " + Marshal.GetLastWin32Error() + ").");
    }
}
'@

    exit [VaultDevProcessJob]::Run()
}
catch {
    [Console]::Error.WriteLine('[dev] Windows process job failed. ' + $_.Exception.GetBaseException().Message)
    exit 1
}
