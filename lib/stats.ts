/** Linear-interpolated percentile — identical to Postgres percentile_cont. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return s[lo];
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}
export const median = (v: number[]) => percentile(v, 0.5);

export function summarise(values: number[]) {
  if (!values.length) return { n: 0, low: null, median: null, high: null, p25: null, p75: null };
  return {
    n: values.length,
    low: Math.min(...values),
    high: Math.max(...values),
    median: median(values),
    p25: percentile(values, 0.25),
    p75: percentile(values, 0.75),
  };
}

export const MIN_BAND_N = 3;
