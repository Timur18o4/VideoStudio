using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("VideoStudio Webstudio")]
[assembly: AssemblyProduct("VideoStudio Webstudio")]
[assembly: AssemblyDescription("Lokale Videoerstellung mit Firefox")]
[assembly: AssemblyVersion("1.2.0.0")]

internal static class WebstudioLauncher
{
    const string InstallRoot = @"E:\Scripte\VideoStudio";

    static string Hash(Stream stream)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    static string FileHash(string file)
    {
        using (var stream = File.OpenRead(file))
            return Hash(stream);
    }

    static string InstallProgram(string root)
    {
        using (var zip = Assembly.GetExecutingAssembly().GetManifestResourceStream("Webstudio.zip"))
        {
            string folder = Path.Combine(root, "Webstudio");
            string dest = Path.Combine(folder, Hash(zip).Substring(0, 16));
            if (File.Exists(Path.Combine(dest, "app.py")))
                return dest;
            Directory.CreateDirectory(folder);
            string stage = Path.Combine(folder, ".setup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(stage);
            try
            {
                zip.Position = 0;
                using (var archive = new ZipArchive(zip, ZipArchiveMode.Read, true))
                    archive.ExtractToDirectory(stage);
                try { Directory.Move(stage, dest); }
                catch (IOException) { if (!File.Exists(Path.Combine(dest, "app.py"))) throw; }
                return dest;
            }
            finally { if (Directory.Exists(stage)) Directory.Delete(stage, true); }
        }
    }

    static void InstallLauncher(string root, string source)
    {
        string dest = Path.Combine(root, "Webstudio.exe");
        if (String.Equals(Path.GetFullPath(source), Path.GetFullPath(dest), StringComparison.OrdinalIgnoreCase))
            return;
        if (File.Exists(dest))
        {
            if (FileHash(source) == FileHash(dest)) return;
            if (FileVersionInfo.GetVersionInfo(dest).ProductName != "VideoStudio Webstudio")
                throw new IOException("Eine andere Datei verwendet bereits den Namen " + dest);
        }
        string stage = Path.Combine(root, ".webstudio-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            File.Copy(source, stage);
            if (File.Exists(dest)) File.Replace(stage, dest, null);
            else
            {
                try { File.Move(stage, dest); }
                catch (IOException) { if (!File.Exists(dest) || FileHash(source) != FileHash(dest)) throw; }
            }
        }
        finally { if (File.Exists(stage)) File.Delete(stage); }
    }

    static int Run(string root, bool background)
    {
        string python = Path.Combine(root, @".venv\Scripts\python.exe");
        string program = InstallProgram(root);
        string pending = Path.Combine(root, ".webstudio-setup-pending");
        if (!File.Exists(python) || File.Exists(pending))
        {
            File.WriteAllText(pending, "1.2");
            if (!File.Exists(python))
            {
                string local = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Python\Python312\python.exe");
                Setup(File.Exists(local) ? local : "py.exe", (File.Exists(local) ? "" : "-3.12 ") + "-m venv \"" + Path.Combine(root, ".venv") + "\"");
            }
            Setup(python, "-m pip install -r \"" + Path.Combine(program, "requirements-frontend.txt") + "\"");
            File.Delete(pending);
        }
        InstallLauncher(root, Assembly.GetExecutingAssembly().Location);
        var start = new ProcessStartInfo(python);
        start.Arguments = "-B -u \"" + Path.Combine(program, "app.py") + "\" --data \"" +
                          Path.Combine(root, "Daten") + "\" --firefox --webstudio";
        if (background) start.Arguments += " --no-browser";
        start.WorkingDirectory = program;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardError = true;
        start.StandardErrorEncoding = Encoding.UTF8;
        start.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
        using (var process = Process.Start(start))
        {
            // Keep only recent diagnostics, even if the server runs for days.
            var recent = new StringBuilder();
            char[] chars = new char[2048];
            int count;
            while ((count = process.StandardError.Read(chars, 0, chars.Length)) != 0)
            {
                recent.Append(chars, 0, count);
                if (recent.Length > 8192) recent.Remove(0, recent.Length - 8192);
            }
            process.WaitForExit();
            if (process.ExitCode != 0)
                throw new InvalidOperationException(recent.Length == 0 ? "Startfehler (" + process.ExitCode + ")." : recent.ToString().Trim());
        }
        return 0;
    }

    static void Setup(string executable, string arguments)
    {
        var start = new ProcessStartInfo(executable, arguments);
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        using (var process = Process.Start(start))
        {
            process.WaitForExit();
            if (process.ExitCode != 0) throw new IOException("Einrichtung fehlgeschlagen. Python 3.12 und Internetverbindung prüfen, dann erneut starten.");
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        try { return Run(InstallRoot, Array.IndexOf(args, "--background") >= 0); }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "VideoStudio Webstudio", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
