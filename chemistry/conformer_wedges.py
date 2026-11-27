"""Translate drawn perspective wedges into local torsion constraints for 3D."""
import math
from i18n import tr

import numpy as np
from rdkit import Chem
from rdkit.Chem import rdMolTransforms
from rdkit.Geometry import Point3D


def constraints(mol, graph):
    """Use a plain drawn p–b–a path to define the reference plane for a wedge a–d."""
    index = {atom['id']: i for i, atom in enumerate(graph['atoms'])}
    drawing = mol.GetConformer()
    neighbors = [[] for _ in index]
    for edge in graph['bonds']:
        a, b = index[edge['a']], index[edge['b']]
        neighbors[a].append((b, edge))
        neighbors[b].append((a, edge))

    def plain_heavy(i, edge):
        return (mol.GetAtomWithIdx(i).GetAtomicNum() > 1
                and edge.get('style', 'plain') not in ('wedge', 'hash', 'wavy', 'crossed'))

    rows, unresolved = [], 0
    for edge in graph['bonds']:
        mark = edge.get('style')
        if mark not in ('wedge', 'hash') or edge.get('order', 1) != 1:
            continue
        a, d = index[edge['a']], index[edge['b']]
        if mol.GetAtomWithIdx(a).GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED:
            continue
        axes = [(b, mol.GetBondBetweenAtoms(a, b)) for b, e in neighbors[a] if b != d and plain_heavy(b, e)]
        if len(axes) != 1 or axes[0][1].IsInRing() or axes[0][1].GetBondType() != Chem.BondType.SINGLE:
            unresolved += 1
            continue
        b = axes[0][0]
        ba = drawing.GetAtomPosition(a) - drawing.GetAtomPosition(b)
        refs = []
        for p, link in neighbors[b]:
            if p in (a, d) or not plain_heavy(p, link):
                continue
            pb = drawing.GetAtomPosition(b) - drawing.GetAtomPosition(p)
            cross = pb.CrossProduct(ba).z
            length = pb.Length() * ba.Length()
            if length and abs(cross) > length * 0.12:
                refs.append((-link.get('order', 1), p, cross))
        if not refs:
            unresolved += 1
            continue
        _, p, cross = min(refs)
        sign = (1 if cross > 0 else -1) * (1 if mark == 'wedge' else -1)
        rows.append(((p, b, a, d), sign))
    return rows, unresolved


def follows(conf, rows):
    return all(25 <= rdMolTransforms.GetDihedralDeg(conf, *indices) * sign <= 155 for indices, sign in rows)


def restrain(field, rows, mmff):
    add_torsion = field.MMFFAddTorsionConstraint if mmff else field.UFFAddTorsionConstraint
    for (p, b, a, d), sign in rows:
        low, high = (35, 145) if sign > 0 else (-145, -35)
        add_torsion(p, b, a, d, False, low, high, 40.0)
    field.Initialize()
    return field.Minimize(maxIts=2000)


def align_to_drawing(conf, graph, indices):
    """Align the reference plane by a proper rotation, preserving handedness."""
    p, b, a, _ = indices
    positions = conf.GetPositions()
    drawn = np.array([(atom['x'], -atom['y'], 0) for atom in graph['atoms']])

    def basis(points):
        x = points[b] - points[p]
        x /= np.linalg.norm(x)
        z = np.cross(x, points[a] - points[b])
        normal = np.linalg.norm(z)
        if normal < 1e-8:
            raise ValueError(tr('Die Bezugsebene der Keilbindungen konnte nicht ausgerichtet werden.','The reference plane of the wedge bonds could not be aligned.'))
        z /= normal
        return np.stack([x, np.cross(z, x), z])

    aligned = (positions - positions.mean(axis=0)) @ basis(positions).T @ basis(drawn)
    for i, point in enumerate(aligned):
        conf.SetAtomPosition(i, Point3D(*point))
