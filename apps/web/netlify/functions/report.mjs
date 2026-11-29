// Report a problem / Suggest an idea, by email: railjoiner.com's Netlify Function. All of it is
// in ../report.mjs, which the tests run. Reached at /api/report.
import { createReportHandler } from '../report.mjs'

export default createReportHandler()

// Netlify's own rate limit, applied before the function runs and shared by every instance of
// it: one address may ask twenty times a minute, which covers opening the form (a check that
// mail is set up) and sending, many times over.
export const config = {
  path: '/api/report',
  rateLimit: {
    windowLimit: 20,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
}
