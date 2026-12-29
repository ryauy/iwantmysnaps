using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

sealed class Engine : IDisposable
{
    public readonly string Token = Guid.NewGuid().ToString();
    public readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    public readonly string Origin;
    readonly Process node;
    readonly HttpClient http;
    readonly IntPtr job;

    public Engine()
    {
        var socket = new TcpListener(IPAddress.Loopback, 0);
        socket.Start();
        var port = ((IPEndPoint)socket.LocalEndpoint).Port.ToString();
        socket.Stop();
        Origin = "http://127.0.0.1:" + port;
        http = new HttpClient(new HttpClientHandler {
            UseProxy = false, UseCookies = false, AllowAutoRedirect = false
        }) { BaseAddress = new Uri(Origin), Timeout = TimeSpan.FromSeconds(15) };

        var start = new ProcessStartInfo(Path.Combine(Root, "node.exe"), "server.js") {
            UseShellExecute = false, WorkingDirectory = Path.Combine(Root, "web"), CreateNoWindow = true
        };
        var env = start.EnvironmentVariables;
        env.Clear();
        env["SystemRoot"] = Environment.GetEnvironmentVariable("SystemRoot");
        env["PATH"] = Environment.SystemDirectory;
        env["HOSTNAME"] = "127.0.0.1";
        env["PORT"] = port;
        env["NEXT_TELEMETRY_DISABLED"] = "1";
        env["IWANT_DESKTOP_TOKEN"] = Token;
        var appData = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if (!String.IsNullOrEmpty(appData) && Path.IsPathRooted(appData))
            env["IWANT_STATS_DIR"] = Path.Combine(appData, "iwantmysnaps");
        env["FFMPEG_PATH"] = Path.Combine(Root, "ffmpeg.exe");
        env["FFPROBE_PATH"] = Path.Combine(Root, "ffprobe.exe");
        env["IWANT_EXIFTOOL_PATH"] = Path.Combine(Root, "exif", "exiftool.exe");
        env["TMPDIR"] = env["TEMP"] = env["TMP"] = Root.TrimEnd('\\');
        job = CreateJobObject(IntPtr.Zero, null);
        try
        {
            var limits = new JobLimits { Flags = 0x2000 }; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)))
                throw new Win32Exception();
            node = Process.Start(start);
            if (!AssignProcessToJobObject(job, node.Handle))
            {
                var error = new Win32Exception();
                if (!node.HasExited) node.Kill();
                throw error;
            }
        }
        catch { Dispose(); throw; }
    }

    public bool Alive { get { return !node.HasExited; } }

    public async Task Verify()
    {
        string expected;
        using (var sha = SHA256.Create())
            expected = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Token))).Replace("-", "").ToLowerInvariant();
        var timer = Stopwatch.StartNew();
        while (Alive && timer.Elapsed.TotalSeconds < 45)
        {
            try
            {
                using (var response = await http.GetAsync("/api/desktop"))
                {
                    if (response.StatusCode != HttpStatusCode.OK ||
                        (await response.Content.ReadAsStringAsync()) != expected || !Alive)
                        throw new InvalidDataException("Could not verify the local app.");
                    return;
                }
            }
            catch (HttpRequestException) { }
            await Task.Delay(150);
        }
        throw new IOException("The local app could not start. Please reopen iwantmysnaps.");
    }

    public async Task Save(string id, string target)
    {
        var partial = Path.Combine(Path.GetDirectoryName(target), "." + Guid.NewGuid() + ".part");
        bool exists = File.Exists(target);
        await Verify();
        using (var request = new HttpRequestMessage(HttpMethod.Get, "/api/download?sessionId=" + id))
        {
            request.Headers.Add("Cookie", "iwant=" + Token);
            using (var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead))
            {
                if (response.StatusCode != HttpStatusCode.OK || response.Content.Headers.ContentType == null ||
                    response.Content.Headers.ContentType.MediaType != "application/zip")
                    throw new IOException("The export is unavailable.");
                try
                {
                    using (var output = new FileStream(partial, FileMode.CreateNew, FileAccess.Write, FileShare.None, 131072, true))
                        await response.Content.CopyToAsync(output);
                    await Task.Run(() => {
                        using (var archive = ZipFile.OpenRead(partial))
                            if (archive.Entries.Count == 0) throw new InvalidDataException();
                        if (exists) File.Replace(partial, target, null);
                        else File.Move(partial, target);
                    });
                }
                finally { if (File.Exists(partial)) File.Delete(partial); }
            }
        }
    }

    public void Dispose()
    {
        if (job != IntPtr.Zero) CloseHandle(job);
        if (node != null) { node.WaitForExit(5000); node.Dispose(); }
        http.Dispose();
    }

    // Windows x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION. Closing this job also
    // reaps any running FFmpeg, FFprobe or ExifTool children if the window dies.
    [StructLayout(LayoutKind.Explicit, Size = 144)]
    struct JobLimits { [FieldOffset(16)] public uint Flags; }
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
}
