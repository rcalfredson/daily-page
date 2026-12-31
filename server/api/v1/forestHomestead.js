// Shared route adapter; the application service enforces development account availability.
export function buildForestHomesteadRouteHandler({ service }) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store'); res.vary('Cookie');
    if (!req.user?.id) return res.status(401).json({ code: 'AUTHENTICATION_REQUIRED' });
    try {
      const suggesting = req.method !== 'POST' && req.query.site === '1' && Object.keys(req.query).length === 1;
      if (!suggesting && Object.keys(req.query).length) return res.status(400).json({ code: 'HOME_INVALID_INPUT' });
      const result = suggesting ? await service.suggest({ ownerUserId: req.user.id })
        : req.method !== 'POST' ? await service.read({ ownerUserId: req.user.id })
          : await service.mutate({ ownerUserId: req.user.id, command: req.body });
      return res.json(result);
    } catch (error) {
      const code = error.code || error.message;
      const invalid = ['HOME_INVALID_INPUT', 'CONSTRUCTION_INVALID_AMOUNTS'].includes(code);
      const conflict = ['HOME_CONFLICT', 'CONSTRUCTION_CONFLICT', 'HOME_TERRAIN_CHANGED', 'HOME_FOREST_CHANGED',
        'HOME_OPERATION_CONFLICT', 'HOME_ALREADY_ESTABLISHED', 'HOME_PLACEMENT_COLLISION', 'HOME_NOT_ESTABLISHED',
        'HOME_SITE_UNAVAILABLE', 'HOME_SITE_CHANGED', 'HOME_SUPPLIES_UNAVAILABLE', 'HOME_SUPPLIES_REQUIRED', 'HOME_CART_NOT_READY',
        'HOME_CART_FRAME_NOT_OWNED', 'HOME_ORCHARD_CHANGED', 'HOME_ORCHARD_UNAVAILABLE', 'HOME_ORCHARD_DYE_LOCKED',
        'HOME_ROCKY_EDGE_CHANGED', 'HOME_ROCKY_EDGE_UNAVAILABLE', 'HOME_ORCHARD_PLANTING_BLOCKED', 'HOME_OUTING_UNAVAILABLE', 'HOME_VILLAGE_UNAVAILABLE', 'HOME_VILLAGE_CHANGED', 'HOME_GOODS_CHANGED',
        'HOME_STRUCTURE_BLOCKED', 'HOME_PIECE_BLOCKED', 'HOME_PIECE_ACCESS_BLOCKED', 'HOME_PIECE_CHANGED', 'HOME_PIECE_LIMIT',
        'CONSTRUCTION_INSUFFICIENT_MATERIAL', 'CONSTRUCTION_CAPACITY', 'COMPANION_ENCOUNTER_CHANGED'].includes(code);
      const disabled = code === 'HOME_DISABLED';
      return res.status(invalid ? 400 : conflict ? 409 : disabled ? 403 : 503)
        .json({ code: invalid || conflict || disabled ? code : 'HOME_UNAVAILABLE',
          ...(code === 'HOME_STRUCTURE_BLOCKED' ? { problem: error.problem } : {}) });
    }
  };
}
