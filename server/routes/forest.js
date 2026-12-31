import { forestHomesteadDevelopmentEnabled, forestSpatialDevelopmentEnabled, homesteadDevelopmentEnvironment } from '../services/forestHomesteadAvailability.js';
import express from 'express';

import optionalAuth from '../middleware/optionalAuth.js';
import { canEnterForest, privateForestResponse, requireForestPage } from '../middleware/forestAccess.js';
import { addI18n } from '../services/i18n.js';
import { getPreferredContentLang } from '../services/localeContext.js';
import { forestReturnLocator } from '../../public/js/forest-writing-navigation.js';
import {
  ForestOwnerSceneBootstrapError,
  readForestOwnerSceneBootstrap
} from '../services/forestOwnerSceneBootstrap.js';

const router = express.Router();

router.get('/forest/about', privateForestResponse, optionalAuth, addI18n(['forestAbout']), (req, res) => {
  const { t, baseUrl } = res.locals;
  const title = t('forestAbout.meta.title');
  const description = t('forestAbout.meta.description');
  return res.render('forest/about', {
    user: req.user, canPlay: canEnterForest(req), title, description,
    socialTitle: title, socialDescription: description,
    socialImageUrl: baseUrl + '/assets/img/forest-about-social.jpg',
    socialImageAlt: t('forestAbout.imageAlt'),
    socialCardType: 'summary_large_image', openGraphType: 'website'
  });
});

export function buildForestRouteHandler({
  readBootstrap = readForestOwnerSceneBootstrap
} = {}) {
  return async function forestRoute(req, res) {
    const { t } = res.locals;
    try {
      const locator = forestReturnLocator(req.query);
      const developmentEnabled = forestHomesteadDevelopmentEnabled(req.user.id);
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
        spatialEnabled: forestSpatialDevelopmentEnabled(req.user.id),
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
  optionalAuth,
  requireForestPage,
  addI18n(['forestScene', 'forestAbout']),
  buildForestRouteHandler()
);

export default router;
