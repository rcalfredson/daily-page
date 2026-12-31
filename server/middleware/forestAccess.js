import { forestReleasePolicy } from '../services/forestReleasePolicy.js';

export function privateForestResponse(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  if (typeof res.vary === 'function') res.vary('Cookie');
  else res.set('Vary', 'Cookie');
  next();
}

// Run after optionalAuth. Account identifiers in URLs and payloads never select a principal.
function hasSession(req) {
  return req.authSession?._id && req.user?.id && String(req.authSession.userId) === req.user.id;
}

export function canEnterForest(req) {
  return Boolean(hasSession(req) && req.user.verified === true && forestReleasePolicy().canPlay(req.user.id));
}

export function requireForestPage(req, res, next) {
  if (canEnterForest(req)) return next();
  return res.redirect(302, res.locals.uiPath('/forest/about'));
}

export function requireForestApi(req, res, next) {
  if (canEnterForest(req)) return next();
  const authenticated = hasSession(req);
  const code = authenticated ? 'FOREST_ACCESS_RESTRICTED' : 'AUTHENTICATION_REQUIRED';
  return res.status(authenticated ? 403 : 401).json({ code, error: code });
}
