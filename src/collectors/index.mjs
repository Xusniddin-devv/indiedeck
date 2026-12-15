import { Runner } from './runner.mjs';
import limits from './limits.mjs';
import disk from './disk.mjs';
import { sites } from './sites.mjs';
import revenuecat from './revenuecat.mjs';
import paddle from './paddle.mjs';
import appstore from './appstore.mjs';
import reviews from './reviews.mjs';
import sentry from './sentry.mjs';
import renewals from './renewals.mjs';

export function allCollectors() {
  return [limits, disk, sites, revenuecat, paddle, appstore, reviews, sentry, renewals];
}

export function createRunner({ config, log, env = process.env }) {
  return new Runner({ config, collectors: allCollectors(), log, env });
}
