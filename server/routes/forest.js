import { forestHomesteadDevelopmentEnabled, forestSpatialDevelopmentEnabled, homesteadDevelopmentEnvironment } from '../services/forestHomesteadAvailability.js';
import express from 'express';

import { isAuthenticated } from '../middleware/auth.js';
import { addI18n } from '../services/i18n.js';
import { getPreferredContentLang } from '../services/localeContext.js';
import { forestReturnLocator } from '../../public/js/forest-writing-navigation.js';
import {
  ForestOwnerSceneBootstrapError,
  readForestOwnerSceneBootstrap
} from '../services/forestOwnerSceneBootstrap.js';
import { privateForestResponse } from './forestWriting.js';

const router = express.Router();

export function buildForestRouteHandler({
  readBootstrap = readForestOwnerSceneBootstrap
} = {}) {
  return async function forestRoute(req, res) {
    const { t } = res.locals;
    try {
      const locator = forestReturnLocator(req.query);
      const developmentEnabled = forestHomesteadDevelopmentEnabled(req.user.id);
      const spatialEnabled = forestSpatialDevelopmentEnabled(req.user.id);
      const bootstrap = await readBootstrap({
        ownerUserId: req.user.id,
        ...(developmentEnabled ? { includeTraveler: true } : {}),
        ...(locator ? { ...locator, preferredContentLang: getPreferredContentLang(res) } : {})
      });
      return res.status(200).render('forest/index', {
        title: t('forestScene.meta.title'),
        description: t('forestScene.meta.description'),
        user: req.user,
        homesteadEnabled: developmentEnabled
          || bootstrap.homesteadEstablished && homesteadDevelopmentEnvironment(),
        structureEnabled: developmentEnabled,
        spatialEnabled,
        navigationDebug: spatialEnabled && req.query?.navDebug === '1',
        forestStatus: bootstrap.status,
        bootstrap
      });
    } catch (error) {
      console.error('Forest scene bootstrap failed:', error?.name || 'Error');
      return res.status(error instanceof ForestOwnerSceneBootstrapError
        && error.code === 'INVALID_OWNER_SCENE_INPUT' ? 400 : 503).render('forest/index', {
        title: t('forestScene.meta.title'),
        description: t('forestScene.meta.description'),
        user: req.user,
        forestStatus: 'unavailable',
        bootstrap: null
      });
    }
  };
}

router.get(
  '/forest',
  privateForestResponse,
  isAuthenticated,
  addI18n(['forestScene']),
  buildForestRouteHandler()
);

export default router;
