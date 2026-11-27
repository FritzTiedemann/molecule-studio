import React from 'react';
import { label } from './app-language';
import { store } from './store';
import type { SceneObject } from './types';

const roles = [
  ['reactant', 'Edukt', 'Reactant'],
  ['product', 'Produkt', 'Product'],
  ['reagent', 'Reagenz', 'Reagent'],
  ['catalyst', 'Katalysator', 'Catalyst'],
] as const;

export function setSchemaRole(id: string, role: string) {
  if (store.state.readonly) return;
  if (role !== 'auto' && !roles.some(([key]) => key === role)) return;
  store.change(
    label('Reaktionsrolle ändern', 'Change reaction role'),
    () => {
      const row = store.reaction?.objects.find(item => item.id === id && item.graph);
      if (!row) return;
      if (row.octetRole && row.role) row.autoRole = row.role;
      row.octetRole = role === 'auto';
      row.role = row.octetRole ? row.autoRole : role;
      row.roleMode = row.role ? 'manual' : 'auto';
      row.roleSource = row.octetRole ? 'computed' : 'manual';
    },
    false,
  );
}

export function ReactionRole({
  row,
  onChange,
  schema = true,
}: {
  row: SceneObject;
  onChange?: (role: string) => void;
  schema?: boolean;
}) {
  const current = roles.find(([key]) => key === row.role);
  const automatic = current ? label(current[1], current[2]) : label('offen', 'unassigned');
  const value = schema && !(row.roleMode === 'manual' && !row.octetRole) ? 'auto' : row.role || 'auto';
  return (
    <select
      aria-label={label('Rolle für ', 'Role for ') + (row.name || label('Struktur', 'Structure'))}
      value={value}
      disabled={store.state.readonly}
      onChange={e => (onChange ?? (role => setSchemaRole(row.id, role)))(e.target.value)}
    >
      <option value="auto">
        {schema ? label('Automatisch', 'Automatic') + ' · ' + automatic : label('Rolle wählen', 'Choose role')}
      </option>
      {roles.map(([key, de, en]) => (
        <option key={key} value={key}>
          {label(de, en)}
        </option>
      ))}
    </select>
  );
}
