import { editSpatialBuild, emptySpatialBuild, playerCanKeepSupport } from '../../public/js/forest-spatial-construction.js';

import { createSpatialStudyLandscape, spatialStudyGround } from '../../public/js/forest-spatial-study-ground.js';
export { spatialStudyGround };

export function createSpatialStudyState(prepared) {
  let state = emptySpatialBuild();
  if (!prepared) return state;
  const edit = command => {
    const next = editSpatialBuild(state, command, spatialStudyGround);
    if (next.problem) throw new Error(next.problem);
    state = next;
  };
  for (const [side, x] of [['left', 24], ['right', 128]]) {
    edit({ action: 'establish', id: `front-${side}`, point: { x, y: -104, z: 24 }, height: 48 });
    edit({ action: 'establish', id: `back-${side}`, point: { x, y: -208, z: 24 }, height: 48 });
    edit({ action: 'extend', id: `ramp-${side}`, from: `front-${side}/top`, point: { x, y: -12, z: 24 }, grounded: true });
  }
  const span = (id, ...corners) => edit({ action: 'span', id, corners });
  span('ramp-west', 'ramp-left/end', 'ramp-right/end', 'front-left/top');
  span('ramp-east', 'ramp-right/end', 'front-right/top', 'front-left/top');
  span('deck-west', 'front-left/top', 'front-right/top', 'back-left/top');
  span('deck-east', 'front-right/top', 'back-right/top', 'back-left/top');
  return state;
}

export function registerSpatialStudy(app, json, sameOrigin, { seed, writingTrees }) {
  const landscape = createSpatialStudyLandscape(seed, { writingTrees });
  const obstacles = landscape.obstacles();
  const states = new Map(['empty', 'prepared'].map(site => [site, { build: createSpatialStudyState(site === 'prepared'), receipts: new Map() }]));
  const route = '/__study/spatial/:site';
  app.get(route, (req, res) => {
    const site = states.get(req.params.site);
    return site ? res.set('Cache-Control', 'no-store').json(site.build) : res.sendStatus(404);
  });
  app.post(route, json, sameOrigin, (req, res) => {
    const site = states.get(req.params.site);
    if (!site) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store');
    const command = req.body;
    if (!command || typeof command.id !== 'string' || command.id.length > 80
      || !/^[a-z0-9/-]{1,80}$/i.test(command.id) || typeof command.operationId !== 'string'
      || !/^[a-f0-9-]{36}$/.test(command.operationId) || !Number.isSafeInteger(command.revision)) {
      return res.status(400).json({ problem: 'Invalid construction request.' });
    }
    const fingerprint = JSON.stringify(command);
    const receipt = site.receipts.get(command.operationId);
    if (receipt === fingerprint) return res.json(site.build);
    if (receipt || command.revision !== site.build.revision) {
      return res.status(409).json({ ...site.build, problem: 'The clearing changed. Review this edit and try again.' });
    }
    const { stance } = command;
    if (!stance || typeof stance.support !== 'string' || ![stance.x, stance.y, stance.z].every(Number.isFinite)) {
      return res.status(400).json({ problem: 'Choose a valid working position.' });
    }
    const next = editSpatialBuild(site.build, command, landscape.ground, obstacles);
    if (next.problem) return res.status(422).json(next);
    if (!playerCanKeepSupport(site.build, next, stance, landscape.ground, obstacles)) {
      return res.status(422).json({ problem: 'Step off this surface before editing it.' });
    }
    site.build = next;
    site.receipts.set(command.operationId, fingerprint);
    if (site.receipts.size > 128) site.receipts.delete(site.receipts.keys().next().value);
    return res.json(site.build);
  });
}
