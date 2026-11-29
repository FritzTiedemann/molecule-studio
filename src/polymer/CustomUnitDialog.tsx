// A repeat unit of the user's own (user's test 28.11.2026: “one should be able to make own building blocks from the
// structural formula and name them”). Two ways: the unit as SMILES with two attachment points (*), or a monomer drawn
// in this project whose C=C double bond opens (vinyl and acrylic monomers). The chemistry worker checks it and gives
// the formula of the unit in the chain, its mass and a picture (chemistry/polymer3d.py).
import { useEffect, useState } from 'react';
import { CompactDialog } from '../CompactDialog';
import { label as t } from '../app-language';
import { store } from '../store';
import { chem } from '../core';
import { formulaText, parseFormula } from './formula';
import type { LibraryUnit } from './model';

type Checked = { smiles: string; formula: string; mass: number; svg: string; monomer?: string; display: string };

export function CustomUnitDialog({ onSave, onClose }: { onSave: (u: LibraryUnit) => void; onClose: () => void }) {
  const [way, setWay] = useState<'smiles' | 'monomer'>('smiles');
  const [smiles, setSmiles] = useState('*CC(C)(C(=O)OC)*');
  const [molecule, setMolecule] = useState('');
  const [name, setName] = useState('');
  const [abbr, setAbbr] = useState('');
  const [checked, setChecked] = useState<Checked | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const molecules = store.project.molecules;
  // Checked again a moment after each change.
  useEffect(() => {
    let alive = true;
    setChecked(null);
    setProblem('');
    const timer = setTimeout(async () => {
      try {
        let request: any;
        if (way === 'smiles') {
          if (!smiles.trim()) return;
          request = { smiles };
        } else {
          const m = molecules.find(x => x.id === molecule);
          if (!m) return;
          const info: any = await chem('analyze', { graph: m.graph });
          request = { monomer: info.smiles };
          if (!name.trim() && alive) setName('Poly(' + m.name + ')');
        }
        setBusy(true);
        const r: any = await chem('polymerUnit', request);
        if (!alive) return;
        if (r.problem) setProblem(r.problem);
        else setChecked(r);
      } catch (e) {
        if (alive) setProblem(String((e as any)?.message || e));
      } finally {
        if (alive) setBusy(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [way, smiles, molecule]);
  const save = () => {
    if (!checked || !name.trim()) return;
    const monomer = way === 'monomer' ? molecules.find(x => x.id === molecule)?.name || '' : '';
    onSave({
      id: 'u-' + Math.random().toString(36).slice(2, 10),
      abbr: (abbr.trim() || name.trim().slice(0, 6)).slice(0, 12),
      de: name.trim().slice(0, 80),
      en: name.trim().slice(0, 80),
      smiles: checked.smiles,
      formula: checked.formula,
      monomer: { de: monomer, en: monomer },
      kind: 'custom',
    } as LibraryUnit);
  };
  return (
    <CompactDialog label={t('Eigene Wiederholungseinheit', 'Own repeat unit')} onClose={onClose}>
      <form
        className="library-dialog poly-new"
        onSubmit={e => {
          e.preventDefault();
          save();
        }}
      >
        <h2>{t('Eigene Wiederholungseinheit', 'Own repeat unit')}</h2>
        <div className="poly-start" role="radiogroup">
          <label>
            <input type="radio" checked={way === 'smiles'} onChange={() => setWay('smiles')} />
            {t(
              'Strukturformel als SMILES mit zwei Anknüpfungspunkten *',
              'Structural formula as SMILES with two attachment points *',
            )}
          </label>
          <label>
            <input
              type="radio"
              checked={way === 'monomer'}
              onChange={() => setWay('monomer')}
              disabled={!molecules.length}
            />
            {t(
              'Aus einem Monomer dieses Projekts (die C=C-Doppelbindung öffnet sich)',
              'From a monomer in this project (its C=C double bond opens)',
            )}
            {!molecules.length && (
              <small className="hint"> – {t('kein Molekül im Projekt', 'no molecule in the project')}</small>
            )}
          </label>
        </div>
        {way === 'smiles' ? (
          <label className="field">
            <span>SMILES</span>
            <input
              value={smiles}
              onChange={e => setSmiles(e.target.value)}
              placeholder="*CC(C)(C(=O)OC)*"
              spellCheck={false}
            />
            <small className="hint">
              {t(
                'Das erste * ist der Kopf, das zweite der Schwanz der Einheit; dort hängen die Nachbareinheiten. ' +
                  'Beispiele: *CC(C)(C(=O)OC)* (PMMA), *OCCOC(=O)c1ccc(cc1)C(=O)* (PET). ' +
                  'Eine Formel lässt sich auch im Molekül-Editor zeichnen und als SMILES kopieren.',
                'The first * is the head, the second the tail of the unit; the neighbouring units attach there. ' +
                  'Examples: *CC(C)(C(=O)OC)* (PMMA), *OCCOC(=O)c1ccc(cc1)C(=O)* (PET). ' +
                  'A formula can also be drawn in the molecule editor and copied as SMILES.',
              )}
            </small>
          </label>
        ) : (
          <label className="field">
            <span>{t('Monomer', 'Monomer')}</span>
            <select value={molecule} onChange={e => setMolecule(e.target.value)}>
              <option value="">{t('Molekül wählen …', 'Choose a molecule…')}</option>
              {molecules.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="poly-unit-preview">
          {checked ? (
            <>
              <div className="poly-unit-picture" dangerouslySetInnerHTML={{ __html: checked.svg }} />
              <dl className="poly-facts">
                <dt>{t('Formel der Einheit', 'Formula of the unit')}</dt>
                <dd>{formulaText(parseFormula(checked.formula))}</dd>
                <dt>{t('Masse der Einheit', 'Mass of the unit')}</dt>
                <dd>{checked.mass.toLocaleString(t('de-DE', 'en-US'), { maximumFractionDigits: 2 })} g/mol</dd>
                {checked.monomer && (
                  <>
                    <dt>{t('Monomer', 'Monomer')}</dt>
                    <dd>{formulaText(parseFormula(checked.monomer))}</dd>
                  </>
                )}
              </dl>
            </>
          ) : (
            <p className={problem ? 'warning poly-note' : 'hint'}>
              {problem || (busy ? t('Wird geprüft …', 'Checking…') : '')}
            </p>
          )}
        </div>
        <div className="poly-two">
          <label className="field">
            <span>{t('Name', 'Name')}</span>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={t('z. B. Polymethylmethacrylat', 'e.g. poly(methyl methacrylate)')}
              maxLength={80}
            />
          </label>
          <label className="field">
            <span>{t('Kürzel', 'Abbreviation')}</span>
            <input value={abbr} onChange={e => setAbbr(e.target.value)} placeholder="PMMA" maxLength={12} />
          </label>
        </div>
        <div className="button-row">
          <button type="button" onClick={onClose}>
            {t('Abbrechen', 'Cancel')}
          </button>
          <button type="submit" className="primary" disabled={!checked || !name.trim()}>
            {t('Einheit anlegen', 'Create unit')}
          </button>
        </div>
      </form>
    </CompactDialog>
  );
}
