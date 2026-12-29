using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyProduct("iwantmysnaps")]
[assembly: AssemblyTitle("iwantmysnaps")]
[assembly: AssemblyCompany("Ryan")]

static class Portable
{
    [STAThread]
    static int Main()
    {
        var root = Path.Combine(Path.GetTempPath(), "iws-" + Guid.NewGuid().ToString("N"));
        bool created = false;
        try
        {
            var acl = new DirectorySecurity();
            acl.SetAccessRuleProtection(true, false);
            acl.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User,
                FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Allow));
            Directory.CreateDirectory(root, acl);
            created = true;
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using (var archive = new ZipArchive(stream, ZipArchiveMode.Read))
                archive.ExtractToDirectory(root);

            var info = new ProcessStartInfo(Path.Combine(root, "iwantmysnaps.exe")) {
                WorkingDirectory = root, UseShellExecute = false
            };
            foreach (string name in new[] { "TEMP", "TMP", "TMPDIR" })
                info.EnvironmentVariables[name] = root;
            using (var child = Process.Start(info))
            {
                child.WaitForExit();
                return child.ExitCode;
            }
        }
        catch (Exception e)
        {
            MessageBox.Show("Could not open iwantmysnaps.\n\n" + e.Message,
                "iwantmysnaps", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally
        {
            if (created)
            {
                // The WebView process can outlive the window briefly.
                for (int i = 0; i < 50 && Directory.Exists(root); ++i)
                {
                    try { Directory.Delete(root, true); }
                    catch (IOException) { Thread.Sleep(150); }
                    catch (UnauthorizedAccessException) { Thread.Sleep(150); }
                }
                if (Directory.Exists(root))
                    MessageBox.Show("Windows could not remove this temporary folder:\n" + root,
                        "iwantmysnaps", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
    }
}
