import { buildForestHomesteadRouteHandler } from './forestHomestead.js';
import { buildForestTravelerRouteHandler } from './forestTraveler.js';
import { forestHomesteadApplication } from '../../services/forestHomesteadApplication.js';
import { forestSpatialDevelopmentEnabled } from '../../services/forestHomesteadAvailability.js';
import { forestGarden } from '../../services/forestGarden.js';
import { ForestGardenError } from '../../services/forestGardenStore.js';
import { readForestOwnerTerrainRegion } from '../../services/forestOwnerTerrainRegion.js';
import { canonicalForestWritingLink } from '../../services/forestAuthoredObjectFormat.js';
import { forestAuthoredObjectRead, ForestAuthoredObjectReadError } from '../../services/forestAuthoredObjectRead.js';
import { Router } from 'express';

import optionalAuth from '../../middleware/optionalAuth.js';
import { getPreferredContentLang } from '../../services/localeContext.js';
import {
  ForestAuthoredDiagnosticExportError,
  readForestAuthoredDiagnosticExport
} from '../../services/forestAuthoredDiagnosticExport.js';
import {
  forestAuthoredObjectMutations,
  FOREST_AUTHORED_MUTATION_PROTOCOL_VERSION,
  ForestAuthoredMutationError
} from '../../services/forestAuthoredObjectMutation.js';
import {
  enforceForestAuthoredMutationRateLimit,
  ForestAuthoredMutationRateLimitError
} from '../../services/forestAuthoredMutationRateLimit.js';
import {
  ForestAuthoredPlacementError
} from '../../services/forestAuthoredPlacement.js';
import {
  ForestAuthoredRegionManifestError,
  readForestAuthoredRegionManifest
} from '../../services/forestAuthoredRegionManifest.js';
import {
  deliverForestOwnerRegionAssets,
  ForestOwnerRegionAssetDeliveryError,
  FOREST_OWNER_REGION_MAX_ASSET_REQUEST
} from '../../services/forestOwnerRegionAssetDelivery.js';
import {
  ForestOwnerRegionManifestError,
  readForestOwnerRegionManifest
} from '../../services/forestOwnerRegionManifest.js';
import {
  ForestOwnerTreeInspectionError,
  inspectForestOwnerTree
} from '../../services/forestOwnerTreeInspection.js';
import {
  ForestOwnerTreeInclusionError,
  setForestOwnerTreeInclusion
} from '../../services/forestOwnerTreeInclusion.js';
import { requestOrigin } from '../../services/corsPolicy.js';
import {
  FOREST_AUTHORED_COORDINATE_LIMIT
} from '../../db/schemas/ForestAuthoredObjectSchema.js';

const router = Router();

const QUERY_FIELDS = Object.freeze(['cells', 'cursor', 'limit']);
const AUTHORED_QUERY_FIELDS = Object.freeze(['cells', 'cursor', 'limit', 'version']);
const AUTHORED_DIAGNOSTIC_QUERY_FIELDS = Object.freeze([
  'includeRemoved', 'cursor', 'limit', 'version'
]);
const ASSET_QUERY_FIELDS = Object.freeze(['cells', 'cursor', 'assetKeys', 'transport']);
const INSPECTION_QUERY_FIELDS = Object.freeze(['cursor', 'limit']);
const CELL_ID_PATTERN = /^(-?(?:0|[1-9]\d*)):(-?(?:0|[1-9]\d*))$/;
const CELLS_QUERY_MAX_LENGTH = 256;
const ASSET_KEYS_QUERY_MAX_LENGTH = FOREST_OWNER_REGION_MAX_ASSET_REQUEST * 401;
const UUID_V4_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function invalidRequest(message) {
  throw new ForestOwnerRegionManifestError('INVALID_OWNER_REGION_INPUT', message);
}

function parseCells(value, invalid = invalidRequest) {
  if (typeof value !== 'string' || !value.length || value.length > CELLS_QUERY_MAX_LENGTH) {
    invalid('cells must be a bounded comma-separated string.');
  }
  return value.split(',').map((cellId) => {
    const match = CELL_ID_PATTERN.exec(cellId);
    if (!match) invalid('cells contains an invalid exact cell id.');
    const cellX = Number(match[1]);
    const cellY = Number(match[2]);
    if (`${cellX}:${cellY}` !== cellId) {
      invalid('cells must use canonical signed integer ids.');
    }
    return { cellX, cellY };
  });
}

function invalidAuthoredRegionRequest(message) {
  throw new ForestAuthoredRegionManifestError('INVALID_AUTHORED_REGION_INPUT', message);
}

function manifestRequest(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    invalidRequest('The region query is invalid.');
  }
  const extraFields = Object.keys(query).filter(field => !QUERY_FIELDS.includes(field));
  if (extraFields.length) invalidRequest('The region query contains unsupported fields.');
  if (Array.isArray(query.cursor) || Array.isArray(query.limit)) {
    invalidRequest('The region query contains repeated scalar fields.');
  }
  return {
    cells: parseCells(query.cells),
    cursor: query.cursor || null,
    limit: query.limit
  };
}

function authoredManifestRequest(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    invalidAuthoredRegionRequest('The authored region query is invalid.');
  }
  const extraFields = Object.keys(query).filter(
    field => !AUTHORED_QUERY_FIELDS.includes(field)
  );
  if (extraFields.length || Array.isArray(query.cursor) || Array.isArray(query.limit)
    || query.version !== undefined && !['1', '2'].includes(query.version)) {
    invalidAuthoredRegionRequest('The authored region query contains unsupported fields.');
  }
  return {
    ...(query.version === undefined ? {} : { version: query.version }),
    cells: parseCells(query.cells, invalidAuthoredRegionRequest),
    cursor: query.cursor || null,
    limit: query.limit
  };
}

function invalidAuthoredDiagnosticRequest(message) {
  throw new ForestAuthoredDiagnosticExportError(
    'INVALID_AUTHORED_DIAGNOSTIC_INPUT', message
  );
}

function authoredDiagnosticRequest(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    invalidAuthoredDiagnosticRequest('The authored diagnostic query is invalid.');
  }
  const extraFields = Object.keys(query).filter(
    field => !AUTHORED_DIAGNOSTIC_QUERY_FIELDS.includes(field)
  );
  if (extraFields.length
    || Array.isArray(query.includeRemoved)
    || Array.isArray(query.cursor)
    || Array.isArray(query.limit)
    || query.version !== undefined && !['1', '2'].includes(query.version)
    || !['true', 'false'].includes(query.includeRemoved)) {
    invalidAuthoredDiagnosticRequest(
      'The authored diagnostic query contains unsupported fields.'
    );
  }
  return {
    ...(query.version === undefined ? {} : { version: query.version }),
    includeRemoved: query.includeRemoved === 'true',
    cursor: query.cursor || null,
    limit: query.limit
  };
}

function assetRequest(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    invalidRequest('The asset query is invalid.');
  }
  const extraFields = Object.keys(query).filter(field => !ASSET_QUERY_FIELDS.includes(field));
  if (extraFields.length) invalidRequest('The asset query contains unsupported fields.');
  if (Array.isArray(query.cursor)
    || Array.isArray(query.assetKeys)
    || Array.isArray(query.transport)) {
    invalidRequest('The asset query contains repeated scalar fields.');
  }
  if (typeof query.assetKeys !== 'string'
    || !query.assetKeys.length
    || query.assetKeys.length > ASSET_KEYS_QUERY_MAX_LENGTH) {
    invalidRequest('assetKeys must be a bounded comma-separated string.');
  }
  return {
    cells: parseCells(query.cells),
    cursor: query.cursor || null,
    assetKeys: query.assetKeys.split(','),
    transport: query.transport
  };
}

function inspectionRequest(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    throw new ForestOwnerTreeInspectionError(
      'INVALID_TREE_INSPECTION_INPUT',
      'The inspection query is invalid.'
    );
  }
  const extraFields = Object.keys(query).filter(
    field => !INSPECTION_QUERY_FIELDS.includes(field)
  );
  if (extraFields.length || Array.isArray(query.cursor) || Array.isArray(query.limit)) {
    throw new ForestOwnerTreeInspectionError(
      'INVALID_TREE_INSPECTION_INPUT',
      'The inspection query contains unsupported fields.'
    );
  }
  return { cursor: query.cursor || null, limit: query.limit };
}

function inclusionRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ForestOwnerTreeInclusionError(
      'INVALID_TREE_INCLUSION_INPUT', 'The inclusion body is invalid.'
    );
  }
  const fields = Object.keys(body);
  if (fields.length !== 2 || !fields.includes('hidden') || !fields.includes('expectedRevision')) {
    throw new ForestOwnerTreeInclusionError(
      'INVALID_TREE_INCLUSION_INPUT', 'The inclusion body contains unsupported fields.'
    );
  }
  return { hidden: body.hidden, expectedRevision: body.expectedRevision };
}

function invalidAuthoredMutation(message) {
  throw new ForestAuthoredMutationError('INVALID_AUTHORED_MUTATION_INPUT', message);
}

function exactMutationBody(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    invalidAuthoredMutation('The authored mutation body is invalid.');
  }
  const actual = Object.keys(body);
  if (actual.length !== fields.length || fields.some(field => !actual.includes(field))) {
    invalidAuthoredMutation('The authored mutation body contains unsupported fields.');
  }
  return body;
}

function authoredObjectId(value) {
  const objectId = String(value || '').toLowerCase();
  if (!UUID_V4_PATTERN.test(objectId)) {
    invalidAuthoredMutation('The authored object id is invalid.');
  }
  return objectId;
}

function mutationProtocol(value, allowLinked = false) {
  if (value !== FOREST_AUTHORED_MUTATION_PROTOCOL_VERSION && !(allowLinked && [2, 3].includes(value))) {
    invalidAuthoredMutation('The authored mutation protocol is unsupported.');
  }
  return value;
}

function mutationTerrainToken(value) {
  if (typeof value !== 'string' || !/^[a-f0-9-]{36}:1$/.test(value)) {
    invalidAuthoredMutation('The terrain token is invalid.');
  }
  return value;
}

function mutationCoordinate(value) {
  if (!Number.isSafeInteger(value)
    || Math.abs(value) > FOREST_AUTHORED_COORDINATE_LIMIT) {
    invalidAuthoredMutation('The authored coordinate is invalid.');
  }
  return value;
}

function mutationRevision(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    invalidAuthoredMutation('The authored object revision is invalid.');
  }
  return value;
}

function createMutationRequest(req) {
  const body = exactMutationBody(req.body, ['protocolVersion', 'kind', 'worldX', 'worldY',
    ...(req.body?.protocolVersion === 2 || req.body?.protocolVersion === 3 && Object.hasOwn(req.body, 'writingLink') ? ['writingLink'] : []),
    ...(req.body?.protocolVersion === 3 ? ['terrainToken'] : [])]);
  const protocolVersion = mutationProtocol(body.protocolVersion, true);
  let writingLink;
  if (protocolVersion === 2 || protocolVersion === 3 && Object.hasOwn(body, 'writingLink')) {
    try { writingLink = canonicalForestWritingLink(body.writingLink); }
    catch { invalidAuthoredMutation('The writing relationship is invalid.'); }
  }
  if (body.kind !== 'personal-marker') {
    invalidAuthoredMutation('The authored object kind is unsupported.');
  }
  return {
    objectId: authoredObjectId(req.params.objectId),
    protocolVersion,
    ...(writingLink ? { writingLink } : {}),
    ...(protocolVersion === 3 ? { terrainToken: mutationTerrainToken(body.terrainToken) } : {}),
    kind: body.kind,
    worldX: mutationCoordinate(body.worldX),
    worldY: mutationCoordinate(body.worldY)
  };
}

function moveMutationRequest(req) {
  const body = exactMutationBody(
    req.body,
    ['protocolVersion', 'expectedRevision', 'worldX', 'worldY',
      ...(req.body?.protocolVersion === 3 ? ['terrainToken'] : [])]
  );
  return {
    objectId: authoredObjectId(req.params.objectId),
    protocolVersion: mutationProtocol(body.protocolVersion, true),
    ...(body.protocolVersion === 3 ? { terrainToken: mutationTerrainToken(body.terrainToken) } : {}),
    expectedRevision: mutationRevision(body.expectedRevision),
    worldX: mutationCoordinate(body.worldX),
    worldY: mutationCoordinate(body.worldY)
  };
}

function removalMutationRequest(req) {
  const body = exactMutationBody(req.body, ['protocolVersion', 'expectedRevision']);
  return {
    objectId: authoredObjectId(req.params.objectId),
    protocolVersion: mutationProtocol(body.protocolVersion, true),
    expectedRevision: mutationRevision(body.expectedRevision)
  };
}

const MUTATION_REQUESTS = Object.freeze({
  create: createMutationRequest,
  move: moveMutationRequest,
  remove: removalMutationRequest
});

export function privateForestApiResponse(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  if (typeof res.vary === 'function') res.vary('Cookie');
  else res.set('Vary', 'Cookie');
  next();
}

export function requireForestAuthoredMutationOrigin(req, res, next) {
  // The authored prefix also serves private inspection reads. Browsers do not attach
  // mutation Origin/JSON headers to these requests; authentication still runs afterward.
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const suppliedOrigin = req.get?.('origin');
  const expectedOrigin = requestOrigin(req);
  let normalizedOrigin = null;
  try {
    normalizedOrigin = new URL(suppliedOrigin).origin;
  } catch {
    normalizedOrigin = null;
  }
  if (!normalizedOrigin || !expectedOrigin || normalizedOrigin !== expectedOrigin) {
    return res.status(403).json({
      error: 'FOREST_AUTHORED_MUTATION_ORIGIN_REQUIRED',
      code: 'FOREST_AUTHORED_MUTATION_ORIGIN_REQUIRED'
    });
  }
  if (typeof req.is !== 'function' || !req.is('application/json')) {
    return res.status(415).json({
      error: 'FOREST_AUTHORED_MUTATION_JSON_REQUIRED',
      code: 'FOREST_AUTHORED_MUTATION_JSON_REQUIRED'
    });
  }
  return next();
}

export function buildForestAuthoredRegionRouteHandler({
  readManifest = readForestAuthoredRegionManifest
} = {}) {
  return async function forestAuthoredRegionRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const manifest = await readManifest({
        ownerUserId: req.user.id,
        ...authoredManifestRequest(req.query)
      });
      return res.status(200).json(manifest);
    } catch (error) {
      if (error instanceof ForestAuthoredRegionManifestError) {
        if (error.code === 'AUTHORED_UPGRADE_REQUIRED') {
          return res.status(409).json({
            error: 'FOREST_AUTHORED_UPGRADE_REQUIRED',
            code: 'FOREST_AUTHORED_UPGRADE_REQUIRED'
          });
        }
        if (error.code === 'INVALID_AUTHORED_REGION_INPUT') {
          return res.status(400).json({
            error: 'INVALID_FOREST_AUTHORED_REGION_REQUEST',
            code: 'INVALID_FOREST_AUTHORED_REGION_REQUEST'
          });
        }
        if (error.code === 'AUTHORED_REGION_CHANGED') {
          return res.status(409).json({
            error: 'FOREST_AUTHORED_REGION_CHANGED',
            code: 'FOREST_AUTHORED_REGION_CHANGED'
          });
        }
        if (error.code === 'AUTHORED_REGION_MIGRATION_REQUIRED') {
          return res.status(409).json({
            error: 'FOREST_AUTHORED_MIGRATION_REQUIRED',
            code: 'FOREST_AUTHORED_MIGRATION_REQUIRED'
          });
        }
      }
      console.error(
        'Forest authored region request failed:',
        error instanceof ForestAuthoredRegionManifestError
          ? error.code : 'UNEXPECTED_FAILURE'
      );
      return res.status(503).json({
        error: 'FOREST_AUTHORED_REGION_UNAVAILABLE',
        code: 'FOREST_AUTHORED_REGION_UNAVAILABLE'
      });
    }
  };
}

export function buildForestAuthoredDiagnosticRouteHandler({
  readDiagnostic = readForestAuthoredDiagnosticExport
} = {}) {
  return async function forestAuthoredDiagnosticRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const diagnostic = await readDiagnostic({
        ownerUserId: req.user.id,
        ...authoredDiagnosticRequest(req.query)
      });
      return res.status(200).json(diagnostic);
    } catch (error) {
      if (error instanceof ForestAuthoredDiagnosticExportError) {
        if (error.code === 'AUTHORED_UPGRADE_REQUIRED') {
          return res.status(409).json({
            error: 'FOREST_AUTHORED_UPGRADE_REQUIRED',
            code: 'FOREST_AUTHORED_UPGRADE_REQUIRED'
          });
        }
        if (error.code === 'INVALID_AUTHORED_DIAGNOSTIC_INPUT') {
          return res.status(400).json({
            error: 'INVALID_FOREST_AUTHORED_DIAGNOSTIC_REQUEST',
            code: 'INVALID_FOREST_AUTHORED_DIAGNOSTIC_REQUEST'
          });
        }
        if (error.code === 'AUTHORED_DIAGNOSTIC_MIGRATION_REQUIRED') {
          return res.status(409).json({
            error: 'FOREST_AUTHORED_MIGRATION_REQUIRED',
            code: 'FOREST_AUTHORED_MIGRATION_REQUIRED'
          });
        }
      }
      console.error(
        'Forest authored diagnostic request failed:',
        error instanceof ForestAuthoredDiagnosticExportError
          ? error.code : 'UNEXPECTED_FAILURE'
      );
      return res.status(503).json({
        error: 'FOREST_AUTHORED_DIAGNOSTIC_UNAVAILABLE',
        code: 'FOREST_AUTHORED_DIAGNOSTIC_UNAVAILABLE'
      });
    }
  };
}

function mutationErrorResponse(error, res) {
  if (error instanceof ForestAuthoredMutationRateLimitError) {
    if (error.code === 'AUTHORED_MUTATION_RATE_LIMITED') {
      if (error.retryAfterSeconds) res.set('Retry-After', String(error.retryAfterSeconds));
      return res.status(429).json({
        error: 'FOREST_AUTHORED_MUTATION_RATE_LIMITED',
        code: 'FOREST_AUTHORED_MUTATION_RATE_LIMITED'
      });
    }
    return res.status(503).json({
      error: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE',
      code: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE'
    });
  }
  if (error instanceof ForestAuthoredPlacementError) {
    if (error.code === 'AUTHORED_PLACEMENT_COLLISION') {
      return res.status(409).json({
        error: 'FOREST_AUTHORED_PLACEMENT_COLLISION',
        code: 'FOREST_AUTHORED_PLACEMENT_COLLISION'
      });
    }
    if (error.code === 'AUTHORED_PLACEMENT_DENSITY') {
      return res.status(409).json({
        error: 'FOREST_AUTHORED_PLACEMENT_DENSITY',
        code: 'FOREST_AUTHORED_PLACEMENT_DENSITY'
      });
    }
  }
  if (error instanceof ForestAuthoredMutationError) {
    if ([
      'INVALID_AUTHORED_MUTATION_INPUT',
      'UNSUPPORTED_AUTHORED_MUTATION_PROTOCOL',
      'UNSUPPORTED_AUTHORED_OBJECT_KIND'
    ].includes(error.code)) {
      return res.status(400).json({
        error: 'INVALID_FOREST_AUTHORED_MUTATION_REQUEST',
        code: 'INVALID_FOREST_AUTHORED_MUTATION_REQUEST'
      });
    }
    if ([
      'AUTHORED_CREATE_IDEMPOTENCY_CONFLICT',
      'AUTHORED_OBJECT_CONFLICT'
    ].includes(error.code)) {
      return res.status(409).json({
        error: 'FOREST_AUTHORED_OBJECT_CONFLICT',
        code: 'FOREST_AUTHORED_OBJECT_CONFLICT',
        ...(error.object ? { object: error.object } : {})
      });
    }
    if (['AUTHORED_OBJECT_NOT_FOUND', 'AUTHORED_OBJECT_REMOVED'].includes(error.code)) {
      return res.status(404).json({
        error: 'FOREST_AUTHORED_OBJECT_UNAVAILABLE',
        code: 'FOREST_AUTHORED_OBJECT_UNAVAILABLE',
        ...(error.object ? { object: error.object } : {})
      });
    }
    if (['AUTHORED_WRITING_LINKS_DISABLED', 'AUTHORED_WRITING_UNAVAILABLE', 'AUTHORED_WRITING_DISTANCE'].includes(error.code)) {
      const code = `FOREST_${error.code}`;
      return res.status(409).json({ error: code, code });
    }
    if (error.code === 'AUTHORED_PROTOCOL_UPGRADE_REQUIRED') {
      return res.status(409).json({ error: 'FOREST_AUTHORED_UPGRADE_REQUIRED',
        code: 'FOREST_AUTHORED_UPGRADE_REQUIRED' });
    }
    if (error.code === 'AUTHORED_MIGRATION_REQUIRED') {
      return res.status(409).json({
        error: 'FOREST_AUTHORED_MIGRATION_REQUIRED',
        code: 'FOREST_AUTHORED_MIGRATION_REQUIRED'
      });
    }
    if (error.code === 'AUTHORED_RESETTING') {
      return res.status(409).json({
        error: 'FOREST_AUTHORED_RESETTING',
        code: 'FOREST_AUTHORED_RESETTING'
      });
    }
  }
  return null;
}

export function buildForestAuthoredMutationRouteHandler({
  operation,
  mutate = forestAuthoredObjectMutations[operation],
  enforceRateLimit = enforceForestAuthoredMutationRateLimit
} = {}) {
  if (!MUTATION_REQUESTS[operation]
    || typeof mutate !== 'function'
    || typeof enforceRateLimit !== 'function') {
    throw new Error('Invalid forest authored mutation route dependencies.');
  }
  return async function forestAuthoredMutationRoute(req, res) {
    if (!req.user?.id || !req.authSession?._id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const request = MUTATION_REQUESTS[operation](req);
      await enforceRateLimit({
        ownerUserId: req.user.id,
        authSessionId: String(req.authSession._id)
      });
      const mutation = await mutate({ ownerUserId: req.user.id, ...request });
      return res.status(200).json(mutation);
    } catch (error) {
      const mapped = mutationErrorResponse(error, res);
      if (mapped) return mapped;
      console.error(
        'Forest authored mutation failed:',
        error?.name || 'Error',
        'UNEXPECTED_FAILURE'
      );
      return res.status(503).json({
        error: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE',
        code: 'FOREST_AUTHORED_MUTATION_UNAVAILABLE'
      });
    }
  };
}

export function buildForestOwnerRegionRouteHandler({
  readManifest = readForestOwnerRegionManifest
} = {}) {
  return async function forestOwnerRegionRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const request = manifestRequest(req.query);
      const manifest = await readManifest({
        ownerUserId: req.user.id,
        ...request
      });
      return res.status(200).json(manifest);
    } catch (error) {
      if (error instanceof ForestOwnerRegionManifestError
        && error.code === 'INVALID_OWNER_REGION_INPUT') {
        return res.status(400).json({
          error: 'INVALID_FOREST_REGION_REQUEST',
          code: 'INVALID_FOREST_REGION_REQUEST'
        });
      }
      console.error('Forest owner region request failed:', error?.name || 'Error');
      return res.status(503).json({
        error: 'FOREST_REGION_UNAVAILABLE',
        code: 'FOREST_REGION_UNAVAILABLE'
      });
    }
  };
}

export function buildForestOwnerRegionAssetRouteHandler({
  deliverAssets = deliverForestOwnerRegionAssets,
  spatialEnabled = forestSpatialDevelopmentEnabled
} = {}) {
  return async function forestOwnerRegionAssetRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const request = assetRequest(req.query);
      const delivery = await deliverAssets({
        ownerUserId: req.user.id,
        ...request,
        ...(spatialEnabled(req.user.id) ? { includeSpatial: true } : {})
      });
      return res.status(200).json(delivery);
    } catch (error) {
      if ((error instanceof ForestOwnerRegionManifestError
          && error.code === 'INVALID_OWNER_REGION_INPUT')
        || (error instanceof ForestOwnerRegionAssetDeliveryError
          && error.code === 'INVALID_OWNER_REGION_ASSET_INPUT')) {
        return res.status(400).json({
          error: 'INVALID_FOREST_ASSET_REQUEST',
          code: 'INVALID_FOREST_ASSET_REQUEST'
        });
      }
      if (error instanceof ForestOwnerRegionAssetDeliveryError
        && error.code === 'OWNER_REGION_ASSET_UNAVAILABLE') {
        return res.status(404).json({
          error: 'FOREST_ASSETS_UNAVAILABLE',
          code: 'FOREST_ASSETS_UNAVAILABLE'
        });
      }
      console.error('Forest owner asset request failed:', error?.name || 'Error');
      return res.status(503).json({
        error: 'FOREST_ASSET_DELIVERY_UNAVAILABLE',
        code: 'FOREST_ASSET_DELIVERY_UNAVAILABLE'
      });
    }
  };
}


export function buildForestAuthoredInspectionRouteHandler({ inspect = forestAuthoredObjectRead.inspect } = {}) {
  return async function forestAuthoredInspectionRoute(req, res) {
    if (!req.user?.id) return res.status(401).json({
      error: 'AUTHENTICATION_REQUIRED', code: 'AUTHENTICATION_REQUIRED'
    });
    try {
      if (!req.query || Object.keys(req.query).length) {
        throw new ForestAuthoredObjectReadError('INVALID_AUTHORED_READ_INPUT');
      }
      return res.status(200).json(await inspect({ ownerUserId: req.user.id,
        objectId: req.params.objectId, preferredContentLang: getPreferredContentLang(res) }));
    } catch (error) {
      const code = error instanceof ForestAuthoredObjectReadError ? error.code : null;
      const status = code === 'INVALID_AUTHORED_READ_INPUT' ? 400
        : code === 'AUTHORED_READ_NOT_FOUND' ? 404 : 503;
      const publicCode = status === 400 ? 'INVALID_FOREST_MARKER_INSPECTION_REQUEST'
        : status === 404 ? 'FOREST_MARKER_UNAVAILABLE' : 'FOREST_MARKER_INSPECTION_UNAVAILABLE';
      return res.status(status).json({ error: publicCode, code: publicCode });
    }
  };
}

export function buildForestOwnerTreeInspectionRouteHandler({
  inspectTree = inspectForestOwnerTree
} = {}) {
  return async function forestOwnerTreeInspectionRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const inspection = await inspectTree({
        ownerUserId: req.user.id,
        writingTreeId: req.params.writingTreeId,
        preferredContentLang: getPreferredContentLang(res),
        ...inspectionRequest(req.query)
      });
      return res.status(200).json(inspection);
    } catch (error) {
      if (error instanceof ForestOwnerTreeInspectionError
        && error.code === 'INVALID_TREE_INSPECTION_INPUT') {
        return res.status(400).json({
          error: 'INVALID_FOREST_TREE_INSPECTION_REQUEST',
          code: 'INVALID_FOREST_TREE_INSPECTION_REQUEST'
        });
      }
      if (error instanceof ForestOwnerTreeInspectionError
        && error.code === 'TREE_INSPECTION_NOT_FOUND') {
        return res.status(404).json({
          error: 'FOREST_TREE_UNAVAILABLE',
          code: 'FOREST_TREE_UNAVAILABLE'
        });
      }
      console.error('Forest owner tree inspection failed:', error?.name || 'Error');
      return res.status(503).json({
        error: 'FOREST_TREE_INSPECTION_UNAVAILABLE',
        code: 'FOREST_TREE_INSPECTION_UNAVAILABLE'
      });
    }
  };
}

export function buildForestOwnerTreeInclusionRouteHandler({
  setInclusion = setForestOwnerTreeInclusion
} = {}) {
  return async function forestOwnerTreeInclusionRoute(req, res) {
    if (!req.user?.id) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED', code: 'AUTHENTICATION_REQUIRED'
      });
    }
    try {
      const result = await setInclusion({
        ownerUserId: req.user.id,
        writingTreeId: req.params.writingTreeId,
        ...inclusionRequest(req.body)
      });
      return res.status(200).json(result);
    } catch (error) {
      if (error instanceof ForestOwnerTreeInclusionError) {
        if (error.code === 'INVALID_TREE_INCLUSION_INPUT') {
          return res.status(400).json({
            error: 'INVALID_FOREST_TREE_INCLUSION_REQUEST',
            code: 'INVALID_FOREST_TREE_INCLUSION_REQUEST'
          });
        }
        if (error.code === 'TREE_INCLUSION_NOT_FOUND') {
          return res.status(404).json({
            error: 'FOREST_TREE_UNAVAILABLE', code: 'FOREST_TREE_UNAVAILABLE'
          });
        }
        if (error.code === 'TREE_INCLUSION_CONFLICT') {
          return res.status(409).json({
            error: 'FOREST_TREE_INCLUSION_CONFLICT',
            code: 'FOREST_TREE_INCLUSION_CONFLICT'
          });
        }
      }
      console.error('Forest owner tree inclusion failed:', error?.name || 'Error');
      return res.status(503).json({
        error: 'FOREST_TREE_INCLUSION_UNAVAILABLE',
        code: 'FOREST_TREE_INCLUSION_UNAVAILABLE'
      });
    }
  };
}

export function buildForestOwnerTerrainRegionRouteHandler({ readRegion = readForestOwnerTerrainRegion } = {}) {
  return async function terrainRegion(req, res) {
    if (!req.user?.id) return res.status(401).json({ code: 'AUTHENTICATION_REQUIRED' });
    try {
      if (!req.query || Object.keys(req.query).length !== 2
        || !Object.hasOwn(req.query, 'districts') || typeof req.query.token !== 'string') {
        return res.status(400).json({ code: 'FOREST_TERRAIN_INVALID_INPUT' });
      }
      const districts = parseCells(req.query.districts);
      return res.status(200).json(await readRegion({ ownerUserId: req.user.id,
        districts, token: req.query.token }));
    } catch (error) {
      const code = error.code;
      const status = ['FOREST_TERRAIN_INVALID_INPUT', 'INVALID_OWNER_REGION_INPUT'].includes(code)
        ? 400 : code === 'FOREST_TERRAIN_CHANGED' ? 409 : 503;
      return res.status(status).json({ code: status === 400 ? 'FOREST_TERRAIN_INVALID_INPUT'
        : status === 409 ? 'FOREST_TERRAIN_CHANGED' : 'FOREST_TERRAIN_UNAVAILABLE' });
    }
  };
}


export function buildForestGardenRouteHandler({ service = forestGarden } = {}) {
  return async function gardenRoute(req, res) {
    if (!req.user?.id) return res.status(401).json({ code: 'AUTHENTICATION_REQUIRED' });
    try {
      let result;
      if (req.method === 'GET') {
        if (Object.keys(req.query).some(f => f !== 'cells')) {
          return res.status(400).json({ code: 'GARDEN_INVALID_INPUT' });
        }
        result = await service.read({ ownerUserId: req.user.id,
          cells: req.query.cells === undefined ? null : parseCells(req.query.cells, () => {
            throw new ForestGardenError('GARDEN_INVALID_INPUT');
          }) });
      } else result = await service.mutate({ ownerUserId: req.user.id, command: req.body });
      return res.status(200).json(result);
    } catch (error) {
      const code = error instanceof ForestGardenError ? error.code
        : error instanceof ForestAuthoredPlacementError && error.code === 'AUTHORED_PLACEMENT_COLLISION'
          ? 'GARDEN_COLLISION' : 'GARDEN_UNAVAILABLE';
      return res.status(code === 'GARDEN_INVALID_INPUT' ? 400
        : code === 'GARDEN_UNAVAILABLE' ? 503 : 409).json({ code });
    }
  };
}

const regionHandler = buildForestOwnerRegionRouteHandler();
const authoredRegionHandler = buildForestAuthoredRegionRouteHandler();
const authoredDiagnosticHandler = buildForestAuthoredDiagnosticRouteHandler();
const assetHandler = buildForestOwnerRegionAssetRouteHandler();
const inspectionHandler = buildForestOwnerTreeInspectionRouteHandler();
const inclusionHandler = buildForestOwnerTreeInclusionRouteHandler();
const authoredCreateHandler = buildForestAuthoredMutationRouteHandler({ operation: 'create' });
const authoredMoveHandler = buildForestAuthoredMutationRouteHandler({ operation: 'move' });
const authoredRemovalHandler = buildForestAuthoredMutationRouteHandler({ operation: 'remove' });

const useForestAPI = (app) => {
  app.use('/api/v1/forest', router);
  router.use(privateForestApiResponse);
  router.use('/authored-objects', requireForestAuthoredMutationOrigin);
  router.use('/garden', requireForestAuthoredMutationOrigin);
  router.use('/homestead', requireForestAuthoredMutationOrigin);
  router.use('/traveler', requireForestAuthoredMutationOrigin);
  router.use(optionalAuth);
  router.post('/traveler', buildForestTravelerRouteHandler());
  router.get('/homestead', buildForestHomesteadRouteHandler({ service: forestHomesteadApplication }));
  router.post('/homestead', buildForestHomesteadRouteHandler({ service: forestHomesteadApplication }));
  router.get('/garden', buildForestGardenRouteHandler());
  router.post('/garden', buildForestGardenRouteHandler());
  router.get('/regions', regionHandler);
  router.get('/terrain-regions', buildForestOwnerTerrainRegionRouteHandler());
  router.get('/authored-regions', authoredRegionHandler);
  router.get('/authored-diagnostics', authoredDiagnosticHandler);
  router.get('/authored-objects/:objectId/inspection', buildForestAuthoredInspectionRouteHandler());
  router.get('/assets', assetHandler);
  router.get('/trees/:writingTreeId/inspection', inspectionHandler);
  router.patch('/trees/:writingTreeId/inclusion', inclusionHandler);
  router.put('/authored-objects/:objectId', authoredCreateHandler);
  router.patch('/authored-objects/:objectId/placement', authoredMoveHandler);
  router.post('/authored-objects/:objectId/removal', authoredRemovalHandler);
};

export default useForestAPI;
