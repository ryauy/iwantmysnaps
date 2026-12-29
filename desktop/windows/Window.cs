using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("iwantmysnaps")]
[assembly: AssemblyProduct("iwantmysnaps")]
[assembly: AssemblyCompany("Ryan")]

sealed class Window : Form
{
    readonly Engine engine = new Engine();
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 2048 };
    readonly Dictionary<string, string> folders = new Dictionary<string, string>();
    readonly HashSet<string> unsaved = new HashSet<string>();
    readonly Timer watch = new Timer { Interval = 1000 };
    bool busy;

    [STAThread]
    static int Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            using (var window = new Window()) Application.Run(window);
            return Environment.ExitCode;
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "iwantmysnaps", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    public Window()
    {
        Text = "iwantmysnaps";
        Icon = Icon.ExtractAssociatedIcon(typeof(Window).Assembly.Location);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1020, area.Width), Math.Min(900, area.Height));
        MinimumSize = new Size(420, 480);
        Controls.Add(view);
        Shown += async delegate {
            try { await Start(); }
            catch (Exception e) { if (!IsDisposed) Failed(e.Message); }
        };
        watch.Tick += delegate {
            if (!engine.Alive) Failed("The local app stopped. Reopen iwantmysnaps to try again.");
        };
    }

    void Failed(string message)
    {
        watch.Stop();
        Environment.ExitCode = 1;
        MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !IsDisposed)
        {
            watch.Dispose();
            view.Dispose();
            engine.Dispose();
        }
        base.Dispose(disposing);
    }

    bool ConfirmQuit()
    {
        return MessageBox.Show(this,
            "Quit without saving all your Memories? Your original export and saved files will stay on your computer.",
            Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (busy || (unsaved.Count > 0 && !ConfirmQuit())) e.Cancel = true;
    }

    async Task Start()
    {
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(engine.Root, "profile"));
        var options = env.CreateCoreWebView2ControllerOptions();
        options.IsInPrivateModeEnabled = true;
        await view.EnsureCoreWebView2Async(env, options);
        var core = view.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.NavigationStarting += (s, e) => {
            e.Cancel = e.Uri != engine.Origin + "/" || !engine.Alive || busy || unsaved.Count > 0;
        };
        core.FrameNavigationStarting += (s, e) => e.Cancel = true;
        core.DownloadStarting += (s, e) => e.Cancel = true;
        core.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
        core.NewWindowRequested += (s, e) => {
            e.Handled = true;
            if (e.IsUserInitiated && (e.Uri == "https://accounts.snapchat.com/" || e.Uri == "https://github.com/ryauy"))
                try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); }
                catch (System.ComponentModel.Win32Exception) { }
        };
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        core.WebResourceRequested += (s, e) => {
            if (!engine.Alive || !e.Request.Uri.StartsWith(engine.Origin + "/", StringComparison.Ordinal))
                e.Response = env.CreateWebResourceResponse(null, 403, "Forbidden", "");
        };
        core.WebMessageReceived += (s, e) => {
            if (e.Source != engine.Origin + "/" || core.Source != e.Source) return;
            var data = e.WebMessageAsJson;
            // Dispatch after leaving the WebView callback so native dialogs can run their message loop.
            BeginInvoke(new Action(() => Receive(data)));
        };
        using (var reader = new StreamReader(typeof(Window).Assembly.GetManifestResourceStream("bridge")))
            await core.AddScriptToExecuteOnDocumentCreatedAsync(reader.ReadToEnd().Replace("APP_ORIGIN", engine.Origin));

        await engine.Verify();
        var jar = core.CookieManager;
        var cookie = jar.CreateCookie("iwant", engine.Token, "127.0.0.1", "/");
        cookie.IsHttpOnly = true;
        cookie.IsSecure = false;
        cookie.SameSite = CoreWebView2CookieSameSiteKind.Strict;
        jar.AddOrUpdateCookie(cookie);
        watch.Start();
        core.Navigate(engine.Origin + "/");
    }

    string PickZip()
    {
        using (var dialog = new SaveFileDialog {
            Filter = "ZIP archive (*.zip)|*.zip", DefaultExt = "zip", FileName = "snapchat_memories.zip",
            AddExtension = true, OverwritePrompt = true, RestoreDirectory = true, CheckPathExists = true
        }) return dialog.ShowDialog(this) == DialogResult.OK ? dialog.FileName : null;
    }

    void CheckTarget(string path)
    {
        if ((Path.GetFullPath(path).TrimEnd('\\') + "\\").StartsWith(engine.Root, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Choose a permanent folder.");
    }

    async Task<string> Dispatch(string action, string id)
    {
        string dir = Path.Combine(engine.Root, "exportsnaps", id);
        if (action == "release") { unsaved.Remove(id); return null; }
        if (!File.Exists(Path.Combine(dir, "memories.json"))) throw new InvalidDataException();
        switch (action)
        {
            case "protect":
                unsaved.Add(id);
                return null;
            case "chooseFolder":
                var path = Folder.Pick(this);
                if (path == null) return null;
                CheckTarget(path);
                if (!Directory.Exists(path)) throw new DirectoryNotFoundException();
                File.WriteAllText(Path.Combine(dir, "destination"), path, new UTF8Encoding(false));
                folders[id] = path;
                return path;
            case "showFolder":
                string folder;
                if (!folders.TryGetValue(id, out folder) || !Directory.Exists(folder))
                    throw new DirectoryNotFoundException();
                Process.Start(new ProcessStartInfo(folder) { UseShellExecute = true, Verb = "open" });
                return null;
            case "saveZip":
                var target = PickZip();
                if (target == null) return null;
                CheckTarget(target);
                await engine.Save(id, target);
                unsaved.Remove(id);
                return target;
            default: throw new InvalidOperationException();
        }
    }

    async void Receive(string data)
    {
        int request = 0;
        string value = null, error = null;
        try
        {
            var msg = json.Deserialize<Dictionary<string, object>>(data);
            request = (int)msg["id"];
            var action = (string)msg["action"];
            var id = (string)msg["sessionId"];
            Guid parsed;
            if (busy || !engine.Alive || id == null || id.Length != 36 || !Guid.TryParseExact(id, "D", out parsed))
                throw new InvalidOperationException();
            busy = true;
            try { value = await Dispatch(action, parsed.ToString()); }
            finally { busy = false; }
        }
        catch { error = "Could not finish this action. Check your folder and available space, then try again."; }
        if (!IsDisposed && view.CoreWebView2.Source == engine.Origin + "/")
            view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id = request, value, error }));
    }
}
