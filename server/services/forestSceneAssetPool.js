import { performance } from 'node:perf_hooks';

import {
  generateForestTreeAssetV3,
  generateProjectedForestTreeAssetV3
} from './forestTreeGeneratorV3.js';
import {
  resolveForestPhenotype
} from './forest/v3/phenotype.js';

// Scene-owned, process-local runtime assets. No graphs or diagnostics are retained.
const sceneAssetCache = new Map();

export function clearForestSceneAssetPool() {
  sceneAssetCache.clear();
}

export function forestSceneAssetPoolSize() {
  return sceneAssetCache.size;
}

export function prepareForestSceneAssets(placements, assetProjections = new Map(), { includeSpatial = false } = {}) {
  const startedAt = performance.now();
  const assets = [];
  const required = new Map(placements.map((placement) => [placement.assetKey, placement]));
  let generatedAssetCount = 0;
  let generationDurationMilliseconds = 0;

  for (const [assetKey, placement] of required) {
    let asset = sceneAssetCache.get(assetKey);
    if (!asset || includeSpatial && !asset.spatial) {
      const generationStartedAt = performance.now();
      const phenotype = resolveForestPhenotype(placement.phenotypeId);
      if (!phenotype) throw new Error(`Unknown forest phenotype: ${placement.phenotypeId}`);
      const projection = assetProjections.get(assetKey);
      asset = projection
        ? generateProjectedForestTreeAssetV3(projection, { includeSpatial })
        : generateForestTreeAssetV3(
          { id: `forest-scene-specimen-${placement.treeSeed}` },
          { seed: placement.treeSeed, phenotype, includeSpatial }
        );
      if (asset.cacheKey !== assetKey) throw new Error('Prepared tree asset identity mismatch.');
      sceneAssetCache.set(assetKey, asset);
      generatedAssetCount += 1;
      generationDurationMilliseconds += performance.now() - generationStartedAt;
    }
    if (includeSpatial || !asset.spatial) assets.push(asset);
    else {
      const rasterAsset = { ...asset };
      delete rasterAsset.spatial;
      assets.push(rasterAsset);
    }
  }

  return {
    assets: JSON.parse(JSON.stringify(assets)),
    diagnostics: {
      durationMilliseconds: performance.now() - startedAt,
      generationDurationMilliseconds,
      generatedAssetCount,
      reusedAssetCount: required.size - generatedAssetCount,
      preparedAssetCount: required.size
    }
  };
}

export function prepareForestSceneWithDiagnostics(layout, assetProjections = new Map()) {
  const startedAt = performance.now();
  const { assets, diagnostics } = prepareForestSceneAssets(
    layout.placements, assetProjections
  );
  const scene = JSON.parse(JSON.stringify({ ...layout, assets }));
  return {
    scene,
    diagnostics: {
      ...diagnostics,
      durationMilliseconds: performance.now() - startedAt
    }
  };
}

export function prepareForestScene(layout, assetProjections = new Map()) {
  return prepareForestSceneWithDiagnostics(layout, assetProjections).scene;
}
