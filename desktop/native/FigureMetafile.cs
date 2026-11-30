// Draws a figure (the flat item list of src/figure-export.ts) into an EMF+ metafile with GDI+.
// Why GDI+ and not a hand-written EMF: Word draws plain EMF (GDI) records on screen without anti-aliasing, so lines
// show stair steps. EMF+ records carry anti-aliasing and transparency, and Word, PowerPoint and LibreOffice render
// them smoothly. "Dual" metafiles also contain GDI records for programs that know only EMF.
//
// figure.json: { width, height, unit: "mm" | "pt", items: [ path | text ] }  (see src/figure-export.ts)
//   path: { kind: "path", d: "M x y L x y C x y x y x y Z", fill, evenOdd, stroke, strokeWidth, cap, join, dash }
//   text: { kind: "text", x, y (baseline), text, advances[], size, family, bold, italic, fill, rotate }
//   paint: { color: "#rrggbb", opacity } or null
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

static class FigureMetafile
{
    static float F(object value) { return Convert.ToSingle(value, CultureInfo.InvariantCulture); }

    static Color? Paint(object value)
    {
        var paint = value as Dictionary<string, object>;
        if (paint == null) return null;
        string hex = ((string)paint["color"]).TrimStart('#');
        if (hex.Length != 6) return null;
        float opacity = paint.ContainsKey("opacity") ? Math.Max(0f, Math.Min(1f, F(paint["opacity"]))) : 1f;
        return Color.FromArgb((int)Math.Round(opacity * 255), Convert.ToInt32(hex.Substring(0, 2), 16), Convert.ToInt32(hex.Substring(2, 2), 16), Convert.ToInt32(hex.Substring(4, 2), 16));
    }

    /// <summary>Path data with absolute M, L, C and Z only (as src/figure-export.ts writes it).</summary>
    static GraphicsPath PathOf(string d, float scale, bool evenOdd)
    {
        var path = new GraphicsPath(evenOdd ? FillMode.Alternate : FillMode.Winding);
        var tokens = Regex.Matches(d, @"[MLCZ]|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?", RegexOptions.IgnoreCase);
        int i = 0;
        Func<float> next = () => float.Parse(tokens[i++].Value, CultureInfo.InvariantCulture) * scale;
        PointF current = PointF.Empty;
        bool open = false;
        while (i < tokens.Count)
        {
            string command = tokens[i++].Value.ToUpperInvariant();
            if (command == "M") { if (open) path.StartFigure(); current = new PointF(next(), next()); open = true; }
            else if (command == "L") { var p = new PointF(next(), next()); path.AddLine(current, p); current = p; }
            else if (command == "C")
            {
                var c1 = new PointF(next(), next()); var c2 = new PointF(next(), next()); var p = new PointF(next(), next());
                path.AddBezier(current, c1, c2, p); current = p;
            }
            else if (command == "Z") { path.CloseFigure(); open = false; }
            else throw new InvalidDataException("Ungültiger Pfad.");
        }
        return path;
    }

    /// <summary>Writes the metafile to `output`. `payload` (optional) is stored as a comment (desktop/figure-data.cjs).</summary>
    public static void Write(string figureFile, string output, string payload)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
        var figure = (Dictionary<string, object>)json.DeserializeObject(File.ReadAllText(figureFile, Encoding.UTF8));
        float toMM = (string)figure["unit"] == "mm" ? 1f : 25.4f / 72f;
        float width = F(figure["width"]) * toMM, height = F(figure["height"]) * toMM;
        if (!(width > 0 && height > 0 && width <= 2000 && height <= 2000)) throw new InvalidDataException("Ungültige Abbildungsgröße.");

        using (var screen = Graphics.FromHwnd(IntPtr.Zero))
        {
            IntPtr dc = screen.GetHdc();
            Metafile metafile;
            try { metafile = new Metafile(output, dc, new RectangleF(0, 0, width, height), MetafileFrameUnit.Millimeter, EmfType.EmfPlusDual, "Molecule Studio"); }
            finally { screen.ReleaseHdc(dc); }
            using (metafile)
            using (var g = Graphics.FromImage(metafile))
            {
                // Drawing units are the reference device's pixels, converted here from millimetres; the frame is the
                // figure. Not PageUnit = Millimeter: Word's PDF export (Save as PDF) ignores the EMF+ page transform
                // that unit writes and reads the millimetres as pixels, so figures came out a quarter of their size.
                g.PageUnit = GraphicsUnit.Pixel;
                float scale = toMM * g.DpiX / 25.4f;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.TextRenderingHint = TextRenderingHint.AntiAlias;
                g.CompositingQuality = CompositingQuality.HighQuality;
                if (!string.IsNullOrEmpty(payload)) g.AddMetafileComment(Encoding.ASCII.GetBytes("MSTUDIO1" + payload));
                foreach (Dictionary<string, object> item in (IEnumerable)figure["items"])
                {
                    if ((string)item["kind"] == "path") DrawPath(g, item, scale);
                    else if ((string)item["kind"] == "text") DrawText(g, item, scale);
                }
            }
        }
        DescribeReferenceAt96Dpi(output);
    }

    /// <summary>
    /// GDI+ records in 96-dpi pixels but describes the reference screen with its physical size (e.g. 110 dpi on a
    /// 27-inch WQHD monitor). Word sizes the picture from that description and showed it 15 % too large. The header
    /// now describes the same pixels at 96 dpi, as metafiles recorded by GDI itself do.
    /// </summary>
    static void DescribeReferenceAt96Dpi(string file)
    {
        byte[] emf = File.ReadAllBytes(file);
        int headerSize = BitConverter.ToInt32(emf, 4);
        int deviceX = BitConverter.ToInt32(emf, 72), deviceY = BitConverter.ToInt32(emf, 76);
        if (deviceX <= 0 || deviceY <= 0) return;
        int millimetresX = (int)Math.Round(deviceX * 25.4 / 96), millimetresY = (int)Math.Round(deviceY * 25.4 / 96);
        BitConverter.GetBytes(millimetresX).CopyTo(emf, 80);
        BitConverter.GetBytes(millimetresY).CopyTo(emf, 84);
        if (headerSize >= 108)
        {
            BitConverter.GetBytes((int)Math.Round(deviceX * 25400.0 / 96)).CopyTo(emf, 100);
            BitConverter.GetBytes((int)Math.Round(deviceY * 25400.0 / 96)).CopyTo(emf, 104);
        }
        File.WriteAllBytes(file, emf);
    }

    // toMM in DrawPath and DrawText: figure units to drawing units (pixels of the reference device).
    static void DrawPath(Graphics g, Dictionary<string, object> item, float toMM)
    {
        bool evenOdd = item.ContainsKey("evenOdd") && item["evenOdd"] is bool && (bool)item["evenOdd"];
        using (var path = PathOf((string)item["d"], toMM, evenOdd))
        {
            Color? fill = item.ContainsKey("fill") ? Paint(item["fill"]) : null;
            if (fill.HasValue) using (var brush = new SolidBrush(fill.Value)) g.FillPath(brush, path);
            Color? stroke = item.ContainsKey("stroke") ? Paint(item["stroke"]) : null;
            float strokeWidth = item.ContainsKey("strokeWidth") ? F(item["strokeWidth"]) * toMM : 0;
            if (!stroke.HasValue || strokeWidth <= 0) return;
            using (var pen = new Pen(stroke.Value, strokeWidth))
            {
                string cap = item.ContainsKey("cap") ? (string)item["cap"] : "butt", join = item.ContainsKey("join") ? (string)item["join"] : "miter";
                var lineCap = cap == "round" ? LineCap.Round : cap == "square" ? LineCap.Square : LineCap.Flat;
                pen.StartCap = lineCap; pen.EndCap = lineCap;
                pen.DashCap = cap == "round" ? DashCap.Round : DashCap.Flat;
                pen.LineJoin = join == "round" ? LineJoin.Round : join == "bevel" ? LineJoin.Bevel : LineJoin.MiterClipped;
                pen.MiterLimit = 4;
                var dash = item.ContainsKey("dash") ? item["dash"] as IEnumerable : null;
                if (dash != null)
                {
                    // GDI+ measures dashes in pen widths.
                    var pattern = new List<float>();
                    foreach (object v in dash) pattern.Add(Math.Max(0.01f, F(v) * toMM / strokeWidth));
                    if (pattern.Count >= 2) pen.DashPattern = pattern.ToArray();
                }
                g.DrawPath(pen, path);
            }
        }
    }

    static void DrawText(Graphics g, Dictionary<string, object> item, float toMM)
    {
        Color? fill = item.ContainsKey("fill") ? Paint(item["fill"]) : null;
        string text = (string)item["text"];
        if (!fill.HasValue || string.IsNullOrEmpty(text)) return;
        var style = FontStyle.Regular;
        if (item.ContainsKey("bold") && (bool)item["bold"]) style |= FontStyle.Bold;
        if (item.ContainsKey("italic") && (bool)item["italic"]) style |= FontStyle.Italic;
        float size = F(item["size"]) * toMM, x = F(item["x"]) * toMM, y = F(item["y"]) * toMM;
        FontFamily family;
        try { family = new FontFamily((string)item["family"]); } catch (ArgumentException) { family = new FontFamily("Arial"); }
        if (!family.IsStyleAvailable(style)) style = FontStyle.Regular;
        using (family)
        using (var font = new Font(family, size, style, GraphicsUnit.World))
        using (var brush = new SolidBrush(fill.Value))
        using (var format = (StringFormat)StringFormat.GenericTypographic.Clone())
        {
            format.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces | StringFormatFlags.NoClip;
            // GDI+ places text by the top of the line; the figure gives the baseline.
            float ascent = size * family.GetCellAscent(style) / family.GetEmHeight(style);
            var state = g.Save();
            float rotate = item.ContainsKey("rotate") ? F(item["rotate"]) : 0;
            g.TranslateTransform(x, y);
            if (Math.Abs(rotate) > 0.01) g.RotateTransform(rotate);
            var advances = item.ContainsKey("advances") ? item["advances"] as IList : null;
            if (advances != null && advances.Count == text.Length)
            {
                // Each character at the position the browser measured, so the layout matches the drawing exactly.
                float offset = 0;
                for (int i = 0; i < text.Length; i++)
                {
                    if (char.IsHighSurrogate(text[i]) && i + 1 < text.Length)
                    {
                        g.DrawString(text.Substring(i, 2), font, brush, offset, -ascent, format);
                        offset += (F(advances[i]) + F(advances[i + 1])) * toMM; i++; continue;
                    }
                    if (!char.IsWhiteSpace(text[i])) g.DrawString(text[i].ToString(), font, brush, offset, -ascent, format);
                    offset += F(advances[i]) * toMM;
                }
            }
            else g.DrawString(text, font, brush, 0, -ascent, format);
            g.Restore(state);
        }
    }
}
