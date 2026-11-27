// The Properties panel: ChemDraw's Analysis and Chemical Properties windows in one, for every structure in the
// selection (or the drawing; values for several structures are separated by semicolons, as ChemDraw does). A
// click on a value copies its row; the boxes choose the rows Add to drawing writes under each structure. Decimals
// sets the places of the exact mass, molecular weight and m/z (ChemDraw's Analysis window: 0 to 8, those three
// rows only); Copy report copies every value with the method and source it comes from (ChemDraw's Report…). The
// groups of predicted values have a Predicted heading, and every copy of their values says (predicted). With Online
// search on, Find hazards adds each structure's GHS hazards from PubChem (ChemDraw's PubChem GHS LCSS add-in): the
// pictograms are drawn, and a PubChem CID opens the compound's Safety and Hazards page in the browser.
import { useLayoutEffect, useMemo, useState } from "react";
import { ArrowSquareOut, Check, CopySimple, WarningDiamond } from "@phosphor-icons/react";
import { PanelControls } from "./PanelControls";
import { useMovable } from "./movable";
import { Select } from "./Select";
import { propertyReport, rowLabel, rowName, type PropertyValues } from "./proprows";
import { useLeaving } from "./motion";
import { PICTOGRAMS } from "./ghs";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
// Decimals: ChemDraw's 0 to 8, and Octet's standard places (4 for the exact mass, 2 for the rest).
const DECIMALS: [string, string][] = [["", "Standard"], ...Array.from({ length: 9 }, (_, n): [string, string] => [String(n), String(n)])];

type Props = {
  hosted?: boolean; english?: boolean;
  values: PropertyValues; chosen: string[]; onChoose: (key: string) => void; onCopy: (text: string) => void; onAdd: () => void; onClose: () => void; stacked?: string; // the panel it sits on, when one is open
  decimals?: number; onDecimals: (places?: number) => void;
  online: boolean; onHazards: () => void; onOpen: (cid: string) => void;
};

// A GHS pictogram: the diamond in the error colour (GHS draws it red) and the symbol in ink.
const Pictogram = ({ code }: { code: string }) => (
  <svg className="ghs" viewBox="-50 -50 100 100" role="img" aria-label={`${PICTOGRAMS[code].name} (${code})`}>
    <path className="ghs-diamond" d="M0 -46L46 0L0 46L-46 0Z" />
    {PICTOGRAMS[code].parts.map(([kind, d], i) => <path key={i} className={`ghs-${kind}`} d={d} />)}
  </svg>
);

export function Properties({ hosted, english, values, chosen, onChoose, onCopy, onAdd, onClose, stacked, decimals, onDecimals, online, onHazards, onOpen }: Props) {
  // Pictograms are drawn, and hazard statements go one to a line: each structure's, in turn (from its own value, as a
  // statement can hold a semicolon: H360FD).
  const show = (row: PropertyValues[number][number], v: string) => (row.key === "formula" ? v.replace(/\d/g, (d) => SUB[Number(d)])
    : row.key === "ghs" ? row.values.map((one = "–", k) => <span key={k} className="ghs-set">{one.match(/GHS0[1-9]/g)?.map((c) => <Pictogram key={c} code={c} />) ?? one}</span>)
    : row.key === "hazards" ? row.values.map((one = "–", k) => <span key={k} className="prop-lines">{one.split(/, (?=(?:EUH|H)\d{3})/).map((line, i) => <span key={i}>{line}</span>)}</span>) : v);
  const groups = useMemo(() => values.filter((g) => g.length), [values]);
  // It opens where the Spectrum opens, along the bottom (above the Spectrum when that is open too), and moves by its
  // header.
  const move = useMovable("properties"), leaving = useLeaving();
  // Stacked: it sits on the Spectrum's top edge and shrinks to the room above it, so it never covers the Spectrum's
  // controls.
  const [below, setBelow] = useState(0);
  useLayoutEffect(() => {
    const el = stacked ? document.querySelector<HTMLElement>(".spectrum:not(.minimised)") : null;
    if (!el) return setBelow(0);
    const fit = () => setBelow(el.offsetHeight);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [stacked]);
  return (
    <section className={["properties", stacked && "stacked", leaving && "leaving"].filter(Boolean).join(" ")} aria-label={english?"Properties":"Stoffeigenschaften"} inert={leaving} style={{ ...move.style, ...(stacked ? { "--below": `${below}px` } : {}) } as React.CSSProperties}>
      <header onPointerDown={move.onPointerDown}>
        {!hosted&&<h2>Properties</h2>}
        {!hosted&&<PanelControls close={onClose} />}
      </header>
      <div className="prop-list">
        {groups.map((g, k) => (
          <div key={k} className="prop-group">
            {g.every((r) => r.predicted) && <h3 className="prop-heading">{english?"Estimates":"Schätzwerte"}</h3>}
            {g.map((row) => {
              const text = row.values.map((v) => (v === undefined ? "–" : v)).join("; "), on = chosen.includes(row.key);
              return (
                <div key={row.key} className={`prop-row${text.length > 18 && row.key !== "ghs" ? " long" : ""}`}>
                  <button className="prop-check" role="checkbox" aria-checked={on} aria-label={english?`Add ${rowName(row)} to the drawing`:`In Zeichnung übernehmen: ${rowName(row)}`} data-tip={english?"Add to drawing":"In Zeichnung übernehmen"} onClick={() => onChoose(row.key)}>
                    {on && <Check size={12} />}
                  </button>
                  <span className="prop-name">{rowName(row)}</span>
                  {row.key === "cid" ? (
                    <span className="prop-links">{row.values.map((v, k) => (v ? <button key={k} className="prop-link" aria-label={english?`Open CID ${v} in PubChem`:`CID ${v} in PubChem öffnen`} data-tip={english?"Open in PubChem":"In PubChem öffnen"} onClick={() => onOpen(v)}>{v}<ArrowSquareOut size={12} aria-hidden /></button> : "–"))}</span>
                  ) : (
                    <button className={row.key === "formula" ? "prop-value formula" : "prop-value"} aria-label={(english?"Copy ":"Kopieren · ")+rowLabel(row)+": "+text} data-tip={english?"Copy":"Kopieren"} onClick={() => onCopy(`${rowLabel(row)}: ${text}`)}>{show(row, text)}</button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="prop-foot">
        <button className="prop-add" onClick={onAdd} disabled={!chosen.length}>{english?"Add to drawing":"In die Zeichnung übernehmen"}</button>
        <button className="prop-add" onClick={() => onCopy(propertyReport(values))} disabled={!groups.length} data-tip={english?"Copy every value with its method and source":"Alle Werte mit Methode und Quelle kopieren"}><CopySimple size={16} aria-hidden /> {english?"Copy report":"Bericht kopieren"}</button>
        {online && <button className="prop-add" onClick={onHazards} disabled={!groups.length} data-tip={english?"Find the GHS hazards in PubChem":"GHS-Gefahren in PubChem suchen"}><WarningDiamond size={16} aria-hidden /> {english?"Find hazards":"Gefahren suchen"}</button>}
        <span className="prop-decimals">
          <span className="prop-name">{english?"Decimals":"Nachkommastellen"}</span>
          <Select label={english?"Decimals":"Nachkommastellen"} value={decimals === undefined ? "" : String(decimals)} options={DECIMALS} onChange={(v) => onDecimals(v === "" ? undefined : Number(v))} />
        </span>
      </div>
    </section>
  );
}
