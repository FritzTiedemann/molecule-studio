// Molecule Studio clipboard helper for Office.
// Electron can put PNG and text on the clipboard, but not an Enhanced Metafile (CF_ENHMETAFILE), the vector format
// Word and PowerPoint paste at its true size. This helper writes all formats of a copied figure in one go, and reads
// a metafile back (to find a Molecule Studio drawing in a picture copied from Word).
//
// Built by scripts/build-office-helper.cjs with the C# compiler that ships with the .NET Framework 4.
//
//   OfficeClipboard.exe write [--emf file] [--png file] [--dib pngfile] [--text file] [--custom name file]
//     --dib converts a PNG into a device-independent bitmap on white (for programs that read neither EMF nor PNG).
//   OfficeClipboard.exe read <folder>      writes clipboard.emf / clipboard.png if present, prints the format names
//   OfficeClipboard.exe emf <figure.json> <out.emf> [payload.txt]   draws a figure as EMF+ (FigureMetafile.cs)
//
// Exit code 0 = done, 2 = clipboard busy, 1 = other error (message on stderr).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class OfficeClipboard
{
    const uint CF_UNICODETEXT = 13, CF_ENHMETAFILE = 14, CF_DIB = 8;
    const uint GMEM_MOVEABLE = 0x0002;

    [DllImport("user32.dll", SetLastError = true)] static extern bool OpenClipboard(IntPtr owner);
    [DllImport("user32.dll", SetLastError = true)] static extern bool CloseClipboard();
    [DllImport("user32.dll", SetLastError = true)] static extern bool EmptyClipboard();
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetClipboardData(uint format, IntPtr data);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr GetClipboardData(uint format);
    [DllImport("user32.dll", SetLastError = true)] static extern uint EnumClipboardFormats(uint format);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern uint RegisterClipboardFormat(string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClipboardFormatName(uint format, StringBuilder name, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr GlobalAlloc(uint flags, UIntPtr bytes);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr GlobalLock(IntPtr memory);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GlobalUnlock(IntPtr memory);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr GlobalFree(IntPtr memory);
    [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr memory);
    [DllImport("gdi32.dll", SetLastError = true)] static extern IntPtr SetEnhMetaFileBits(uint size, byte[] data);
    [DllImport("gdi32.dll", SetLastError = true)] static extern uint GetEnhMetaFileBits(IntPtr metafile, uint size, byte[] data);
    [DllImport("gdi32.dll")] static extern bool DeleteEnhMetaFile(IntPtr metafile);

    /// <summary>A message-only window owns the clipboard, so SetClipboardData is valid after EmptyClipboard.</summary>
    sealed class Owner : NativeWindow, IDisposable
    {
        public Owner() { CreateHandle(new CreateParams { Parent = new IntPtr(-3) }); }
        public void Dispose() { DestroyHandle(); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length >= 1 && args[0] == "write") return Write(args);
            if (args.Length == 2 && args[0] == "read") return Read(args[1]);
            if ((args.Length == 3 || args.Length == 4) && args[0] == "emf")
            {
                // emf <figure.json> <out.emf> [payload.txt]: EMF+ with anti-aliasing (FigureMetafile.cs)
                FigureMetafile.Write(args[1], args[2], args.Length == 4 ? File.ReadAllText(args[3], Encoding.ASCII).Trim() : null);
                return 0;
            }
            Console.Error.WriteLine("usage: write [--emf f] [--png f] [--text f] [--custom name f] | read <folder>");
            return 1;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }

    static bool Open(IntPtr owner)
    {
        // Another program may hold the clipboard for a moment.
        for (int attempt = 0; attempt < 40; attempt++)
        {
            if (OpenClipboard(owner)) return true;
            Thread.Sleep(25);
        }
        return false;
    }

    static IntPtr Global(byte[] bytes)
    {
        IntPtr memory = GlobalAlloc(GMEM_MOVEABLE, new UIntPtr((uint)Math.Max(1, bytes.Length)));
        if (memory == IntPtr.Zero) throw new OutOfMemoryException("GlobalAlloc");
        IntPtr target = GlobalLock(memory);
        Marshal.Copy(bytes, 0, target, bytes.Length);
        GlobalUnlock(memory);
        return memory;
    }

    static void Put(uint format, IntPtr data)
    {
        if (SetClipboardData(format, data) == IntPtr.Zero)
        {
            GlobalFree(data);
            throw new InvalidOperationException("SetClipboardData " + format + " failed: " + Marshal.GetLastWin32Error());
        }
    }

    /// <summary>A 24-bit DIB on white (for programs without PNG support), with the PNG's resolution.</summary>
    static byte[] DibFromPng(byte[] png)
    {
        using (var source = new Bitmap(new MemoryStream(png)))
        using (var flat = new Bitmap(source.Width, source.Height, PixelFormat.Format24bppRgb))
        {
            flat.SetResolution(source.HorizontalResolution, source.VerticalResolution);
            using (var g = Graphics.FromImage(flat))
            {
                g.Clear(Color.White);
                g.DrawImage(source, 0, 0, source.Width, source.Height);
            }
            var data = flat.LockBits(new Rectangle(0, 0, flat.Width, flat.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                int stride = (flat.Width * 3 + 3) & ~3;
                var dib = new byte[40 + stride * flat.Height];
                using (var w = new BinaryWriter(new MemoryStream(dib)))
                {
                    w.Write(40); w.Write(flat.Width); w.Write(flat.Height); w.Write((short)1); w.Write((short)24);
                    w.Write(0); w.Write(stride * flat.Height);
                    w.Write((int)Math.Round(source.HorizontalResolution / 0.0254)); w.Write((int)Math.Round(source.VerticalResolution / 0.0254));
                    w.Write(0); w.Write(0);
                }
                var row = new byte[stride];
                for (int y = 0; y < flat.Height; y++)
                {
                    // DIB rows run bottom-up.
                    Marshal.Copy(new IntPtr(data.Scan0.ToInt64() + (long)y * data.Stride), row, 0, Math.Min(stride, Math.Abs(data.Stride)));
                    Buffer.BlockCopy(row, 0, dib, 40 + (flat.Height - 1 - y) * stride, stride);
                }
                return dib;
            }
            finally { flat.UnlockBits(data); }
        }
    }

    static int Write(string[] args)
    {
        string emf = null, png = null, dib = null, text = null;
        var custom = new List<KeyValuePair<string, string>>();
        for (int i = 1; i < args.Length; i++)
        {
            if (args[i] == "--emf" && i + 1 < args.Length) emf = args[++i];
            else if (args[i] == "--png" && i + 1 < args.Length) png = args[++i];
            else if (args[i] == "--dib" && i + 1 < args.Length) dib = args[++i];
            else if (args[i] == "--text" && i + 1 < args.Length) text = args[++i];
            else if (args[i] == "--custom" && i + 2 < args.Length) { custom.Add(new KeyValuePair<string, string>(args[i + 1], args[i + 2])); i += 2; }
            else throw new ArgumentException("Unknown argument " + args[i]);
        }
        // Prepare everything before the clipboard is opened, so it stays locked only briefly.
        byte[] emfBytes = emf != null ? File.ReadAllBytes(emf) : null;
        byte[] pngBytes = png != null ? File.ReadAllBytes(png) : null;
        byte[] dibBytes = dib != null ? DibFromPng(File.ReadAllBytes(dib)) : null;
        byte[] textBytes = text != null ? Encoding.Unicode.GetBytes(File.ReadAllText(text, Encoding.UTF8) + "\0") : null;
        var customBytes = new List<KeyValuePair<uint, byte[]>>();
        foreach (var item in custom) customBytes.Add(new KeyValuePair<uint, byte[]>(RegisterClipboardFormat(item.Key), File.ReadAllBytes(item.Value)));

        using (var owner = new Owner())
        {
            if (!Open(owner.Handle)) return 2;
            try
            {
                EmptyClipboard();
                if (emfBytes != null)
                {
                    IntPtr metafile = SetEnhMetaFileBits((uint)emfBytes.Length, emfBytes);
                    if (metafile == IntPtr.Zero) throw new InvalidOperationException("Invalid metafile");
                    if (SetClipboardData(CF_ENHMETAFILE, metafile) == IntPtr.Zero) { DeleteEnhMetaFile(metafile); throw new InvalidOperationException("SetClipboardData EMF failed"); }
                }
                if (pngBytes != null) Put(RegisterClipboardFormat("PNG"), Global(pngBytes));
                if (dibBytes != null) Put(CF_DIB, Global(dibBytes));
                if (textBytes != null) Put(CF_UNICODETEXT, Global(textBytes));
                foreach (var item in customBytes) Put(item.Key, Global(item.Value));
            }
            finally { CloseClipboard(); }
        }
        return 0;
    }

    static byte[] GlobalBytes(IntPtr memory)
    {
        if (memory == IntPtr.Zero) return null;
        int size = (int)GlobalSize(memory).ToUInt32();
        IntPtr source = GlobalLock(memory);
        if (source == IntPtr.Zero) return null;
        try { var bytes = new byte[size]; Marshal.Copy(source, bytes, 0, size); return bytes; }
        finally { GlobalUnlock(memory); }
    }

    static int Read(string folder)
    {
        Directory.CreateDirectory(folder);
        var names = new List<string>();
        if (!Open(IntPtr.Zero)) return 2;
        try
        {
            uint pngFormat = RegisterClipboardFormat("PNG");
            for (uint format = EnumClipboardFormats(0); format != 0; format = EnumClipboardFormats(format))
            {
                var name = new StringBuilder(256);
                names.Add(GetClipboardFormatName(format, name, name.Capacity) > 0 ? name.ToString() : "#" + format);
            }
            IntPtr metafile = GetClipboardData(CF_ENHMETAFILE);
            if (metafile != IntPtr.Zero)
            {
                uint size = GetEnhMetaFileBits(metafile, 0, null);
                if (size > 0 && size < 64 * 1024 * 1024)
                {
                    var bytes = new byte[size];
                    GetEnhMetaFileBits(metafile, size, bytes);
                    File.WriteAllBytes(Path.Combine(folder, "clipboard.emf"), bytes);
                }
            }
            byte[] pngBytes = GlobalBytes(GetClipboardData(pngFormat));
            if (pngBytes != null && pngBytes.Length < 64 * 1024 * 1024) File.WriteAllBytes(Path.Combine(folder, "clipboard.png"), pngBytes);
            // The drawing itself (copied in Molecule Studio) and ChemDraw's CDX: Electron 45 can no longer read
            // registered clipboard formats, so the helper hands them over.
            byte[] drawing = GlobalBytes(GetClipboardData(RegisterClipboardFormat("Molecule Studio Drawing")));
            if (drawing != null && drawing.Length < 64 * 1024 * 1024) File.WriteAllBytes(Path.Combine(folder, "drawing.json"), drawing);
            byte[] cdx = GlobalBytes(GetClipboardData(RegisterClipboardFormat("ChemDraw Interchange Format")));
            if (cdx != null && cdx.Length < 64 * 1024 * 1024) File.WriteAllBytes(Path.Combine(folder, "clipboard.cdx"), cdx);
        }
        finally { CloseClipboard(); }
        Console.Out.Write(string.Join("\n", names.ToArray()));
        return 0;
    }
}
