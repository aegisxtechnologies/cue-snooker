import type { MetadataRoute } from 'next';

/** Staging and preview deployments ask crawlers to skip everything. Production keeps the private areas out of search. */
export default function robots(): MetadataRoute.Robots {
  const staging = process.env.APP_ENV === 'staging' || process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';
  return { rules: staging ? { userAgent: '*', disallow: '/' } : { userAgent: '*', allow: '/', disallow: ['/admin', '/api', '/overview', '/dashboard'] } };
}
