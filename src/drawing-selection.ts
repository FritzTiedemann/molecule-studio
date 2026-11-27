import { clone, ChemDraw, StudioJoints, StudioFlow, uid } from './core';
import { store } from './store';
import type { SceneObject } from './types';

type Point = { x: number; y: number };

export function selectedObjectIds(objects: SceneObject[], id: string, current: string[], toggle: boolean) {
  const group = objects.find(o => o.id === id)?.groupId;
  const ids = group ? objects.filter(o => o.groupId === group).map(o => o.id) : [id];
  if (toggle)
    return current.includes(id) ? current.filter(key => !ids.includes(key)) : [...new Set([...current, ...ids])];
  return current.includes(id) ? current : ids;
}

export function closeGroups(objects: SceneObject[], ids: string[]) {
  const groups = new Set(objects.filter(o => ids.includes(o.id) && o.groupId).map(o => o.groupId));
  return objects.filter(o => ids.includes(o.id) || (o.groupId && groups.has(o.groupId))).map(o => o.id);
}

export function insidePolygon(point: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

export function updateObjects(label: string, apply: (objects: SceneObject[]) => SceneObject[]) {
  if (store.graph) {
    const graph = clone(store.graph);
    graph.graphics = apply(graph.graphics || []);
    store.replaceGraph(graph, label, false);
  } else if (store.reaction) {
    const scene = clone(store.reaction);
    scene.objects = apply(scene.objects);
    StudioJoints.clean(scene);
    StudioFlow.sync(scene);
    store.replaceReaction(scene, label, false);
  }
}

export function arrangeSelection(action: 'group' | 'ungroup' | 'front' | 'back' | 'left' | 'top') {
  const ids = store.state.selection.objects;
  if (!ids.length) return;
  const labels = {
    group: 'Objekte gruppieren',
    ungroup: 'Gruppe auflösen',
    front: 'Nach vorne',
    back: 'Nach hinten',
    left: 'Linksbündig ausrichten',
    top: 'Oben ausrichten',
  };
  updateObjects(labels[action], objects => {
    const selected = objects.filter(o => ids.includes(o.id)),
      rest = objects.filter(o => !ids.includes(o.id));
    if (action === 'group' && selected.length > 1) {
      const group = uid();
      for (const item of selected) item.groupId = group;
    } else if (action === 'ungroup') {
      for (const item of selected) delete item.groupId;
    } else if (action === 'front' || action === 'back') {
      if (store.graph) for (const item of selected) item.behind = action === 'back';
      return action === 'front' ? [...rest, ...selected] : [...selected, ...rest];
    } else if (action === 'left' || action === 'top') {
      const axis = action === 'left' ? 'x' : 'y',
        bounds = selected.map(o => ChemDraw.objectBounds(o)),
        edge = Math.min(...bounds.map(b => b[axis]));
      for (const [i, o] of selected.entries()) {
        const delta = edge - bounds[i][axis];
        ChemDraw.translateObject(o, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0);
      }
    }
    return objects;
  });
}
