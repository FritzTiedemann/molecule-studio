// The Text tool's palette beside the toolbar (Molecule Studio): the font size of the text box being typed, of the
// picked text boxes or of the next one; italic, superscript and subscript on the characters marked in the box (or on
// all of each picked box); special characters typed at the caret. Its buttons take no focus, so the text being typed
// keeps its caret and selection while they are pressed.

export type TextTarget = "writing" | "picked" | "new";
export type TextFormat = "italic" | "super" | "sub" | "plain";

type Props = {
  language?: "de" | "en";
  target: TextTarget;
  size?: number;
  onSize?: (size: number) => void;
  onFormat?: (what: TextFormat) => void;
  onSymbol?: (symbol: string) => void;
};

const MIN = 4, MAX = 144;

// Each special character with its name (German, English), shown when the pointer rests on it.
const GREEK = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omikron pi rho sigma tau ypsilon phi chi psi omega".split(" ");
const SMALL = Array.from("αβγδεζηθικλμνξοπρστυφχψω").map((c, i): [string, string, string] => {
  const english = GREEK[i].replace("omikron", "omicron").replace("ypsilon", "upsilon");
  return [c, GREEK[i], english];
});
// The capitals that do not look like Latin ones.
const CAPITAL = "Γ Gamma,Δ Delta,Θ Theta,Λ Lambda,Ξ Xi,Π Pi,Σ Sigma,Φ Phi,Ψ Psi,Ω Omega".split(",").map((e): [string, string, string] => {
  const [c, name] = e.split(" ");
  return [c, name, name];
});
const SIGNS: [string, string, string][] = [
  ["°", "Grad", "degree"], ["±", "plus-minus", "plus-minus"], ["−", "Minus", "minus"], ["·", "Mal (Punkt)", "dot"],
  ["×", "Mal", "times"], ["→", "Pfeil", "arrow"], ["⇌", "Gleichgewicht", "equilibrium"], ["⇄", "Hin und zurück", "forward and back"],
  ["↑", "Gas entweicht", "gas evolved"], ["↓", "Niederschlag", "precipitate"], ["‡", "Übergangszustand", "transition state"],
  ["≡", "Dreifachbindung, identisch", "triple bond, identical"], ["≈", "ungefähr", "approximately"], ["≠", "ungleich", "not equal"],
  ["≤", "kleiner gleich", "less or equal"], ["≥", "größer gleich", "greater or equal"], ["∞", "unendlich", "infinity"],
  ["Å", "Ångström", "ångström"], ["µ", "Mikro", "micro"], ["‰", "Promille", "per mille"], ["½", "ein halb", "one half"],
  ["′", "Strich", "prime"], ["″", "Doppelstrich", "double prime"], ["•", "Radikal", "radical"], ["⊕", "Plus im Kreis", "circled plus"],
  ["⊖", "Minus im Kreis", "circled minus"], ["δ⁺", "Partialladung positiv", "partial positive charge"],
  ["δ⁻", "Partialladung negativ", "partial negative charge"],
];

export function TextPalette(p: Props) {
  const en = p.language === "en", t = (de: string, english: string) => (en ? english : de);
  // A press on a button leaves the focus where it is (the text box being typed).
  const keep = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const size = p.size ?? 10, setSize = (n: number) => p.onSize?.(Math.max(MIN, Math.min(MAX, Math.round(n * 2) / 2)));
  const canFormat = p.target !== "new";
  const formats: [TextFormat, string, React.ReactNode][] = [
    ["italic", t("Kursiv", "Italic"), <i>{t("K", "I")}</i>],
    ["super", t("Hochgestellt", "Superscript"), <>x<sup>2</sup></>],
    ["sub", t("Tiefgestellt", "Subscript"), <>x<sub>2</sub></>],
    ["plain", t("Formatierung entfernen", "Remove formatting"), t("Normal", "Plain")],
  ];
  const target = p.target === "writing"
    ? t("Gilt für das Textfeld, das gerade bearbeitet wird. Kursiv, hoch- und tiefgestellt wirken auf die markierten Zeichen.",
      "Applies to the text box being edited. Italic, superscript and subscript apply to the marked characters.")
    : p.target === "picked"
      ? t("Gilt für das ausgewählte Textfeld.", "Applies to the selected text box.")
      : t("Gilt für das nächste Textfeld. Zum Formatieren Text markieren oder ein Textfeld auswählen.", "Applies to the next text box. To format, mark text or select a text box.");
  const symbols = (title: string, list: [string, string, string][]) => (
    <>
      <span className="studio-text-heading">{title}</span>
      <div className="studio-text-symbols">
        {list.map(([c, de, english]) => (
          <button key={c} type="button" title={`${c} ${en ? english : de}`} aria-label={en ? english : de} {...keep} onClick={() => p.onSymbol?.(c)}>{c}</button>
        ))}
      </div>
    </>
  );
  return (
    <>
      <p className="studio-text-target">{target}</p>
      <span className="studio-text-heading">{t("Schriftgröße (pt)", "Font size (pt)")}</span>
      <div className="studio-text-size">
        <button type="button" aria-label={t("Kleiner", "Smaller")} title={t("Kleiner", "Smaller")} {...keep} disabled={size <= MIN} onClick={() => setSize(size - 1)}>−</button>
        <input key={size} type="number" min={MIN} max={MAX} step="0.5" defaultValue={size} aria-label={t("Schriftgröße in pt", "Font size in pt")}
          onBlur={(e) => { const n = Number(e.target.value); if (n >= MIN && n <= MAX) { if (n !== size) setSize(n); } else e.target.value = String(size); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
        <button type="button" aria-label={t("Größer", "Larger")} title={t("Größer", "Larger")} {...keep} disabled={size >= MAX} onClick={() => setSize(size + 1)}>+</button>
      </div>
      <span className="studio-text-heading">{t("Formatieren", "Format")}</span>
      <div className="studio-text-format">
        {formats.map(([what, name, face]) => (
          <button key={what} type="button" disabled={!canFormat} title={name} aria-label={name} {...keep} onClick={() => p.onFormat?.(what)}>{face}</button>
        ))}
      </div>
      {symbols(t("Griechische Buchstaben", "Greek letters"), [...SMALL, ...CAPITAL])}
      {symbols(t("Zeichen", "Signs"), SIGNS)}
    </>
  );
}
