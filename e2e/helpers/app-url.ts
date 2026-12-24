/**
 * Resolve an app-relative route for local Playwright or the deployed static Pages app.
 * PDF_UTILS_PRODUCTION_URL must include the repository base path and end with a slash.
 */
export function appUrl(path = '/') {
  const productionBase = process.env.PDF_UTILS_PRODUCTION_URL;
  if (!productionBase) return path;

  const normalizedBase = productionBase.endsWith('/') ? productionBase : productionBase + '/';
  return new URL(path.replace(/^\/+/, ''), normalizedBase).toString();
}
