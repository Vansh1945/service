const { getCachedConfig } = require('./system-setting-controller');
const {
  resolveMetadataForPath,
  generateOgImagePng,
  renderOgHtmlDocument,
  generateSitemapXml,
} = require('./seo-og-service');

const getSeoMetadata = async (req, res, next) => {
  try {
    const config = await getCachedConfig();
    const pathname = req.query.path || '/';
    const meta = await resolveMetadataForPath({ pathname, query: req.query, config, req });
    res.status(200).json({ success: true, data: meta });
  } catch (error) {
    global.logger.error(`[SeoOgController.getSeoMetadata] ${error.message}`, error);
    next(error);
  }
};

const renderSeoHtml = async (req, res, next) => {
  try {
    const config = await getCachedConfig();
    const pathname = req.query.path || '/';
    const meta = await resolveMetadataForPath({ pathname, query: req.query, config, req });
    const html = renderOgHtmlDocument(meta);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    res.status(meta.notFound ? 404 : 200).send(html);
  } catch (error) {
    global.logger.error(`[SeoOgController.renderSeoHtml] ${error.message}`, error);
    next(error);
  }
};

const getDynamicOgImage = async (req, res, next) => {
  try {
    const config = await getCachedConfig();
    const type = String(req.query.type || 'home').slice(0, 40);
    const id = String(req.query.id || '').slice(0, 40);
    const pngBuffer = await generateOgImagePng({ config, type, id });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, immutable');
    res.status(200).send(pngBuffer);
  } catch (error) {
    global.logger.error(`[SeoOgController.getDynamicOgImage] ${error.message}`, error);
    next(error);
  }
};

const getDynamicSitemap = async (req, res, next) => {
  try {
    const config = await getCachedConfig();
    const xml = await generateSitemapXml({ config });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.status(200).send(xml);
  } catch (error) {
    global.logger.error(`[SeoOgController.getDynamicSitemap] ${error.message}`, error);
    next(error);
  }
};

module.exports = {
  getSeoMetadata,
  renderSeoHtml,
  getDynamicOgImage,
  getDynamicSitemap,
};
