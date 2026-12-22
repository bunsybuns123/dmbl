using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

internal static class Launcher {
    // Replaced by the build with the hash of the exact embedded runtime.
    private const string Version = "PAYLOAD_SHA256";
    [STAThread]
    private static void Main(string[] args) {
        try {
            string root = Environment.GetEnvironmentVariable("DUMBLE_CACHE_ROOT");
            if (String.IsNullOrEmpty(root)) root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dumble", "Runtime");
            root = Path.GetFullPath(root);
            string cacheKey = Version.Substring(0, 16);
            string runtime = Path.Combine(root, cacheKey);
            Directory.CreateDirectory(root);
            // Hold the file lock only during preparation. Process termination releases it.
            using (FileStream gate = Lock(Path.Combine(root, cacheKey + ".lock"))) {
                if (!Valid(runtime)) {
                    string staging = Path.Combine(root, cacheKey + ".staging-" + Guid.NewGuid().ToString("N").Substring(0, 8));
                    try {
                        if (Array.IndexOf(args, "--prepare-runtime") >= 0) Extract(staging);
                        else Prepare(staging);
                        File.WriteAllText(Path.Combine(staging, "ready"), Version);
                        string replaced = runtime + ".old-" + Guid.NewGuid().ToString("N").Substring(0, 8);
                        // Never partially delete a runtime that might still be in use.
                        if (Directory.Exists(runtime)) Directory.Move(runtime, replaced);
                        Directory.Move(staging, runtime);
                        try { if (Directory.Exists(replaced)) Directory.Delete(replaced, true); }
                        catch (IOException) { }
                        catch (UnauthorizedAccessException) { }
                    } finally {
                        if (Directory.Exists(staging)) Directory.Delete(staging, true);
                    }
                }
            }
            if (Array.IndexOf(args, "--prepare-runtime") >= 0) return;
            var start = new ProcessStartInfo(Path.Combine(runtime, "electron.exe"));
            start.WorkingDirectory = runtime;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables["DUMBLE_PORTABLE_EXE"] = Assembly.GetExecutingAssembly().Location;
            // Preserve Electron arguments for diagnostics and normal launch integration.
            start.Arguments = String.Join(" ", Array.ConvertAll(args, Quote));
            // The cache no longer needs a resident launcher to clean up temporary files.
            using (Process child = Process.Start(start)) {
                string pidFile = Environment.GetEnvironmentVariable("DUMBLE_UPDATE_PID_FILE");
                if (!String.IsNullOrEmpty(pidFile)) File.WriteAllText(pidFile, child.Id.ToString());
            }
        } catch (Exception e) {
            if (Array.IndexOf(args, "--prepare-runtime") >= 0) Console.Error.WriteLine(e);
            else MessageBox.Show(e.Message, "Dumble startup failed", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Environment.ExitCode = 1;
        }
    }
    private static void Prepare(string target) {
        Application.EnableVisualStyles();
        using (var form = new Form()) {
            form.Text = "Preparing Dumble";
            form.StartPosition = FormStartPosition.CenterScreen;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.ControlBox = false;
            form.Width = 380;
            form.Height = 115;
            form.Controls.Add(new Label { Text = "Setting up Dumble on this PC. Please wait...", Left = 18, Top = 14, Width = 340 });
            form.Controls.Add(new ProgressBar { Style = ProgressBarStyle.Marquee, Left = 18, Top = 44, Width = 325, Height = 8 });
            Exception failure = null;
            form.Shown += async delegate {
                try { await System.Threading.Tasks.Task.Run(() => Extract(target)); }
                catch (Exception ex) { failure = ex; }
                finally { form.Close(); }
            };
            Application.Run(form);
            if (failure != null) throw failure;
        }
    }
    private static string Quote(string value) {
        var result = new System.Text.StringBuilder("\"");
        int slashes = 0;
        foreach (char c in value) {
            if (c == '\\') { slashes++; continue; }
            result.Append('\\', c == '"' ? slashes * 2 + 1 : slashes);
            result.Append(c);
            slashes = 0;
        }
        result.Append('\\', slashes * 2);
        return result.Append('"').ToString();
    }
    private static FileStream Lock(string path) {
        var timer = Stopwatch.StartNew();
        while (true) {
            try { return new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
            catch (IOException) { if (timer.Elapsed.TotalMinutes >= 5) throw; Thread.Sleep(100); }
        }
    }
    private static bool Valid(string runtime) {
        string manifest = Path.Combine(runtime, "manifest.tsv");
        string ready = Path.Combine(runtime, "ready");
        if (!File.Exists(ready) || File.ReadAllText(ready) != Version || !File.Exists(manifest)) return false;
        // Verify launch-critical files. Stat-ing thousands of dependency/source-map
        // files on every launch is costly on slow disks and virus-scanned devices.
        foreach (string line in File.ReadLines(manifest)) {
            string[] parts = line.Split('\t');
            if (parts.Length != 2) return false;
            string name = parts[0];
            bool critical = name == "electron.exe" ||
                name.StartsWith("resources/chrome-win64/", StringComparison.Ordinal) ||
                name.StartsWith("resources/app/node_modules/koffi/", StringComparison.Ordinal) ||
                name == "resources/app/node_modules/koffi/package.json" ||
                name.StartsWith("resources/app/node_modules/@koromix/koffi-win32-x64/", StringComparison.Ordinal) ||
                (name.StartsWith("resources/app/", StringComparison.Ordinal) &&
                 !name.StartsWith("resources/app/node_modules/", StringComparison.Ordinal));
            if (!critical) continue;
            var info = new FileInfo(SafePath(runtime, parts[0]));
            long length;
            if (!Int64.TryParse(parts[1], out length) || !info.Exists || info.Length != length) return false;
        }
        return true;
    }
    private static string SafePath(string root, string name) {
        string prefix = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
        string destination = Path.GetFullPath(Path.Combine(root, name));
        if (!destination.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid runtime path");
        return destination;
    }
    private static void Extract(string target) {
        using (Stream input = Assembly.GetExecutingAssembly().GetManifestResourceStream("runtime.zip")) {
            using (var sha = SHA256.Create()) {
                string hash = BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
                if (hash != Version) throw new InvalidDataException("The bundled runtime is damaged. Please rebuild or download it again.");
            }
            input.Position = 0;
            using (var archive = new ZipArchive(input, ZipArchiveMode.Read)) {
                foreach (ZipArchiveEntry entry in archive.Entries) {
                    if (entry.FullName.EndsWith("/")) continue;
                    string path = SafePath(target, entry.FullName);
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using (var source = entry.Open())
                    using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) source.CopyTo(output);
                }
            }
        }
    }
}
