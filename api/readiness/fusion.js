import { adjustReadiness, classification } from './lite.js';

export const WEIGHTS = Object.freeze({ predictive: 0.50, hrv: 0.20, rhr: 0.15, sleep: 0.15 });
const validScore = value => Number.isFinite(value) && value >= 0 && value <= 100;
const positive = value => Number.isFinite(value) && value > 0;
const clamp = value => Math.max(0, Math.min(100, value));

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[index] : (sorted[index - 1] + sorted[index]) / 2;
}

// The caller supplies one observation per eligible date from the same series and protocol.
export function normalizePhysiology(metric, current, historyValues) {
  if (metric !== 'hrv' && metric !== 'rhr') throw new RangeError('Invalid metric');
  const history = historyValues.filter(positive);
  if (history.length > 28) throw new RangeError('Expected at most 28 daily values');
  if (!positive(current) || history.length < 7) return null;
  const hrv = metric === 'hrv';
  const transform = hrv ? Math.log : value => value;
  const values = history.map(transform);
  const center = median(values);
  const mad = median(values.map(value => Math.abs(value - center)));
  const scale = Math.max(1.4826 * mad, hrv ? 0.05 : 2);
  const z = (transform(current) - center) / scale;
  const score = clamp(hrv ? 85 + 20 * Math.min(0, z + 0.5) : 85 - 20 * Math.max(0, z - 0.5));
  const flags = [];
  if (hrv && z <= -2) flags.push('hrv_low');
  if (hrv && z >= 3) flags.push('hrv_high_context');
  if (!hrv && z >= 2) flags.push('rhr_high');
  return { score, z, center, mad, scale, n: history.length, mature: history.length >= 14, flags };
}

function confidenceFor(mode, training, hrv, rhr, sleep, physiologyCount) {
  if (mode === 'predictive') return training;
  if (mode === 'physiological') {
    const maturePair = hrv?.mature && rhr?.mature || (hrv?.mature || rhr?.mature) && sleep?.directHigh;
    return maturePair ? 'medium' : 'low';
  }
  if (training === 'high' && hrv?.mature && rhr?.mature && sleep?.directHigh) return 'high';
  return training === 'medium' || training === 'high' || physiologyCount >= 2 ? 'medium' : 'low';
}

export function fuseReadiness({
  predictive = null, trainingConfidence = 'none', hrv = null, rhr = null, sleep = null,
  feedback = null, existingFlags = [],
} = {}) {
  const predicted = validScore(predictive) && Number.isInteger(predictive) && trainingConfidence !== 'none'
    ? predictive : null;
  const H = validScore(hrv?.score) ? hrv : null;
  const R = validScore(rhr?.score) ? rhr : null;
  const S = validScore(sleep?.score) ? sleep : null;
  const components = { predictive: predicted, hrv: H?.score ?? null, rhr: R?.score ?? null, sleep: S?.score ?? null };
  const flags = [...new Set([...existingFlags, ...(H?.flags ?? []), ...(R?.flags ?? []), ...(S && S.score < 50 ? ['sleep_low'] : [])])];
  const physiologyCount = [H, R, S].filter(Boolean).length;
  const missing = Object.keys(components).filter(key => components[key] === null);
  if (predicted === null && (physiologyCount < 2 || !(H || R))) {
    return {
      predicted, base: null, score: null, mode: 'unavailable', confidence: 'none',
      classification: null, components, effectiveWeights: {}, flags, missing,
    };
  }

  const keys = Object.keys(components).filter(key => components[key] !== null);
  // Integer weight units keep exact half-points exact when every input is an integer.
  const units = key => Math.round(100 * WEIGHTS[key]);
  const total = keys.reduce((sum, key) => sum + units(key), 0);
  const weighted = keys.reduce((sum, key) => sum + units(key) * components[key], 0);
  const effectiveWeights = Object.fromEntries(keys.map(key => [key, units(key) / total]));
  const base = Math.round(clamp(weighted / total));
  const score = adjustReadiness(base, feedback);
  const mode = predicted === null ? 'physiological' : physiologyCount ? 'hybrid' : 'predictive';
  const confidence = confidenceFor(mode, trainingConfidence, H, R, S, physiologyCount);
  return { predicted, base, score, mode, confidence, classification: classification(score), components, effectiveWeights, flags, missing };
}

// Reuse the physiological fusion when it can provide a score. Otherwise blend the
// same validated training prediction with explicit self reports; no missing value is zero.
export const RECOVERY_SCORES = Object.freeze({ nothing:0, little:25, moderate:50, well:75, fully:100 });
export function fuseAdaptiveReadiness({ predictive=null, trainingConfidence='none', hrv=null, rhr=null,
  sleep=null, sleepSource=null, recovery=null, feedback=null } = {}) {
  const legacy = fuseReadiness({predictive,trainingConfidence,hrv,rhr,sleep,feedback});
  const hasWearable = validScore(hrv?.score) || validScore(rhr?.score) || (sleepSource==='wearable' && validScore(sleep?.score));
  if (hasWearable && legacy.score !== null) return {...legacy,mode:'wearable',components:{...legacy.components,recovery:null}};
  const components = {predictive:legacy.predicted, sleep:validScore(sleep?.score)?sleep.score:null,
    recovery:typeof recovery==='string' && Object.hasOwn(RECOVERY_SCORES,recovery)?RECOVERY_SCORES[recovery]:null};
  const keys = Object.keys(components).filter(key=>components[key]!==null);
  const weights = {predictive:50,sleep:25,recovery:25};
  const missing = Object.keys(components).filter(key=>components[key]===null);
  if (components.predictive===null && components.recovery===null) return {
    predicted:legacy.predicted,base:null,score:null,mode:'unavailable',confidence:'none',classification:null,
    components,effectiveWeights:{},flags:legacy.flags,missing,
  };
  const total = keys.reduce((sum,k)=>sum+weights[k],0);
  const score = Math.round(clamp(keys.reduce((sum,k)=>sum+weights[k]*components[k],0)/total));
  const mode = keys.length===1 ? components.predictive!==null?'predictive':'subjective' : 'adaptive';
  return {predicted:legacy.predicted,base:score,score,mode,confidence:mode==='predictive'?trainingConfidence:'low',
    classification:classification(score),components,effectiveWeights:Object.fromEntries(keys.map(k=>[k,weights[k]/total])),
    flags:legacy.flags,missing};
}
