/* One immutable plan for both the drag preview and its committed scene. */
(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const types = ['arrow', 'equilibrium', 'retro', 'resonance', 'plus'];
  function plan(scene, type, p, { docking = true, alt = false, tolerance = 18, id = 'scene-insertion-preview' } = {}) {
    if (
      (!types.includes(type) && !root.StudioObjects?.supports({ kind: 'symbol', type })) ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    )
      throw Error(tr('Dieses Zeichen kann hier nicht eingesetzt werden.', 'This symbol cannot be inserted here.'));
    const r = JSON.parse(JSON.stringify(scene)),
      graphic = root.StudioObjects?.supports({ kind: 'symbol', type }),
      o = graphic ? root.StudioObjects.create(type, p, null, id) : { id, kind: 'symbol', type, x: p.x, y: p.y };
    if (type === 'plus') o.text = '+';
    else if (!graphic) Object.assign(o, { x: p.x - 65, x2: p.x + 65, y2: p.y });
    r.objects.push(o);
    const hit = !graphic && docking && !alt ? root.StudioJoints.snap(r, [id], tolerance) : null;
    if (hit) root.StudioJoints.commit(r, [id], hit);
    root.StudioFlow.sync(r);
    root.StudioJoints.inferRoles(r);
    return { scene: r, id, hit };
  }
  root.StudioSceneInsertion = { types, plan };
})(typeof window !== 'undefined' ? window : globalThis);
