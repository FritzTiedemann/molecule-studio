// Molecule Studio updater: replaces the changed files of an installation (program or AI reaction models).
// The program prepares everything (download, unpack, plan); this helper only swaps files, because a running
// program cannot replace its own files. Built by scripts/build-office-helper.cjs; the program copies it to a temp
// folder before starting it, so that it can replace the installed copy too.
//
//   StudioUpdater.exe apply <plan.json>
//
// plan.json (written by desktop/updates.cjs):
//   root       installation folder               staging   folder with the new files (same relative paths)
//   backup     folder for replaced files         replace   [{ path, sha256 }]      remove   [path]
//   manifest   { from, to }  new file list, copied last
//   waitPid    process to wait for (optional)   restart   program to start afterwards (optional)
//   version    version being installed           registry  true: update DisplayVersion in "Apps & Features"
//   result     where to write { ok, version, message }
//
// Safety: every path must stay inside root/staging; every new file must match its SHA-256; on any error all moves
// are undone in reverse order, so the installation is either completely old or completely new.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

static class StudioUpdater
{
    static string Full(string p) { return Path.GetFullPath(p).TrimEnd('\\'); }

    /// <summary>Long-path form for file operations: model folders nest deeper than the old 260-character limit.</summary>
    static string L(string p) { return p.StartsWith(@"\\?\") ? p : @"\\?\" + p; }

    static string Inside(string root, string relative)
    {
        if (string.IsNullOrEmpty(relative) || Array.IndexOf(relative.Split('/', '\\'), "..") >= 0 || relative.Contains(":") || relative.StartsWith("/") || relative.StartsWith("\\"))
            throw new InvalidOperationException("Unzulässiger Pfad im Updateplan: " + relative);
        string full = Full(Path.Combine(root, relative.Replace('/', '\\')));
        if (!full.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Pfad außerhalb der Installation: " + relative);
        return full;
    }

    static string Sha256(string file)
    {
        using (var sha = SHA256.Create())
        using (var stream = File.OpenRead(L(file)))
        {
            var sb = new StringBuilder();
            foreach (byte b in sha.ComputeHash(stream)) sb.Append(b.ToString("x2"));
            return sb.ToString();
        }
    }

    /// <summary>Moves a file, retrying while another process (virus scanner, closing program) still holds it.</summary>
    static void Move(string from, string to)
    {
        Directory.CreateDirectory(L(Path.GetDirectoryName(to)));
        for (int attempt = 0; ; attempt++)
        {
            try { File.Move(L(from), L(to)); return; }
            catch (IOException) { if (attempt >= 40) throw; Thread.Sleep(250); }
            catch (UnauthorizedAccessException) { if (attempt >= 40) throw; Thread.Sleep(250); }
        }
    }

    /// <summary>Waits until no process runs from inside the installation (the program, its Python and Java workers).</summary>
    static void WaitForInstallation(string root, int waitPid)
    {
        if (waitPid > 0)
        {
            try { Process.GetProcessById(waitPid).WaitForExit(120000); } catch (ArgumentException) { }
        }
        int self = Process.GetCurrentProcess().Id;
        for (int i = 0; i < 120; i++)
        {
            bool busy = false;
            foreach (var p in Process.GetProcesses())
            {
                if (p.Id == self) continue;
                try
                {
                    string file = p.MainModule.FileName;
                    if (file != null && file.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase)) { busy = true; break; }
                }
                catch { /* system or other users' processes */ }
            }
            if (!busy) return;
            Thread.Sleep(500);
        }
    }

    static void SetDisplayVersion(string root, string version)
    {
        using (var uninstall = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall", true))
        {
            if (uninstall == null) return;
            foreach (string name in uninstall.GetSubKeyNames())
            {
                using (var key = uninstall.OpenSubKey(name, true))
                {
                    var location = key == null ? null : key.GetValue("InstallLocation") as string;
                    if (location != null && string.Equals(Full(location), root, StringComparison.OrdinalIgnoreCase)) key.SetValue("DisplayVersion", version);
                }
            }
        }
    }

    static int Main(string[] args)
    {
        // Long paths: .NET Framework's old path handling stops at 260 characters.
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling", false);
        AppContext.SetSwitch("Switch.System.IO.BlockLongPaths", false);
        if (args.Length != 2 || args[0] != "apply") { Console.Error.WriteLine("usage: StudioUpdater.exe apply <plan.json>"); return 1; }
        var json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
        var plan = (Dictionary<string, object>)json.DeserializeObject(File.ReadAllText(args[1], Encoding.UTF8));
        string resultFile = plan.ContainsKey("result") ? (string)plan["result"] : null;
        string version = plan.ContainsKey("version") ? (string)plan["version"] : "";
        string restart = plan.ContainsKey("restart") ? (string)plan["restart"] : null;
        var journal = new List<KeyValuePair<string, string>>(); // (from, to) of every move done, for undo
        bool ok = false;
        string message = "";
        try
        {
            string root = Full((string)plan["root"]), staging = Full((string)plan["staging"]), backup = Full((string)plan["backup"]);
            WaitForInstallation(root, plan.ContainsKey("waitPid") ? Convert.ToInt32(plan["waitPid"]) : 0);

            // 1. Check every new file before anything is touched.
            var replace = new List<string[]>();
            foreach (Dictionary<string, object> item in (IEnumerable)plan["replace"])
            {
                string relative = (string)item["path"];
                string source = Inside(staging, relative), target = Inside(root, relative);
                if (!File.Exists(L(source)) || Sha256(source) != (string)item["sha256"]) throw new InvalidOperationException("Neue Datei fehlt oder ist beschädigt: " + relative);
                replace.Add(new[] { source, target, Inside(backup, relative) });
            }
            // 2. Old files aside, new files in.
            foreach (var r in replace)
            {
                if (File.Exists(L(r[1]))) { Move(r[1], r[2]); journal.Add(new KeyValuePair<string, string>(r[1], r[2])); }
                Move(r[0], r[1]); journal.Add(new KeyValuePair<string, string>(r[0], r[1]));
            }
            foreach (object item in (IEnumerable)plan["remove"])
            {
                string relative = (string)item, target = Inside(root, relative);
                if (File.Exists(L(target))) { string aside = Inside(backup, relative); Move(target, aside); journal.Add(new KeyValuePair<string, string>(target, aside)); }
            }
            // 3. The new file list last: until here the installation still describes itself correctly.
            var manifest = (Dictionary<string, object>)plan["manifest"];
            string manifestTarget = Inside(root, (string)manifest["to"]);
            if (File.Exists(L(manifestTarget))) { string aside = Inside(backup, (string)manifest["to"]); Move(manifestTarget, aside); journal.Add(new KeyValuePair<string, string>(manifestTarget, aside)); }
            File.Copy(L(Full((string)manifest["from"])), L(manifestTarget));
            journal.Add(new KeyValuePair<string, string>(null, manifestTarget));
            if (plan.ContainsKey("registry") && (bool)plan["registry"]) { try { SetDisplayVersion(root, version); } catch { } }
            ok = true;
            message = "Update auf " + version + " installiert.";
            try { Directory.Delete(L(backup), true); } catch { }
        }
        catch (Exception e)
        {
            message = e.Message;
            // Undo in reverse order.
            for (int i = journal.Count - 1; i >= 0; i--)
            {
                try
                {
                    if (journal[i].Key == null) File.Delete(L(journal[i].Value));
                    else Move(journal[i].Value, journal[i].Key);
                }
                catch (Exception undo) { message += " | Rücknahme unvollständig: " + undo.Message; }
            }
        }
        if (resultFile != null)
        {
            try { File.WriteAllText(resultFile, json.Serialize(new Dictionary<string, object> { { "ok", ok }, { "version", version }, { "message", message }, { "time", DateTime.UtcNow.ToString("o") } }), new UTF8Encoding(false)); }
            catch { }
        }
        if (!string.IsNullOrEmpty(restart) && File.Exists(restart))
        {
            try { Process.Start(new ProcessStartInfo(restart) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(restart) }); } catch { }
        }
        return ok ? 0 : 1;
    }
}
