export type Ease = (t: number) => number;

export const easeLinear: Ease = (t) => t;
export const easeOutQuad: Ease = (t) => 1 - (1 - t) * (1 - t);
export const easeInOutQuad: Ease = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
export const easeOutBack: Ease = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
export const easeSine: Ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

interface TweenJob {
  elapsed: number;
  duration: number;
  delay: number;
  ease: Ease;
  update: (t: number) => void;
  resolve: () => void;
}

const jobs: TweenJob[] = [];

export function delay(seconds: number): Promise<void> {
  return tween(seconds, () => undefined, easeLinear);
}

export function tween(duration: number, update: (t: number) => void, ease: Ease = easeOutQuad, wait = 0): Promise<void> {
  return new Promise((resolve) => {
    jobs.push({
      elapsed: 0,
      duration: Math.max(duration, 0.0001),
      delay: Math.max(wait, 0),
      ease,
      update,
      resolve,
    });
  });
}

export function stepTweens(deltaSeconds: number): void {
  for (let i = jobs.length - 1; i >= 0; i -= 1) {
    const job = jobs[i];
    job.elapsed += deltaSeconds;
    if (job.elapsed < job.delay) {
      continue;
    }
    const t = Math.min(1, (job.elapsed - job.delay) / job.duration);
    job.update(job.ease(t));
    if (t >= 1) {
      jobs.splice(i, 1);
      job.resolve();
    }
  }
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
