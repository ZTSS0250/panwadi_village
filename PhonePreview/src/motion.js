// Unity's Mathf helpers, so movement and camera feel the same as in the Unity project.

const Turn = Math.PI * 2;

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** Mathf.SmoothDamp. `state` keeps the speed between calls under `key`. */
export function smoothDamp(current, target, state, key, smoothTime, seconds) {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * seconds;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const step = (state[key] + omega * change) * seconds;
  state[key] = (state[key] - omega * step) * decay;
  const next = target + (change + step) * decay;
  if (target > current !== next > target) return next;

  state[key] = 0;
  return target;
}

/** Shortest turn from one angle to another, in radians. */
export const angleBetween = (from, to) => {
  const difference = (((to - from) % Turn) + Turn) % Turn;
  return difference > Math.PI ? difference - Turn : difference;
};
