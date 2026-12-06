// Pure illustrative model, shared by the browser and synthetic tests.
globalThis.StateCost = {
  defaults: { state: 4, bandwidth: 10, compute: 2.4, wait: 0 },
  limits: { state: [0.5, 16], bandwidth: [1, 100], compute: [0.1, 10], wait: [0, 10] },
  normalize(input = {}) {
    return Object.fromEntries(Object.entries(this.defaults).map(([key, fallback]) => {
      const value = Number(input[key]);
      const [min, max] = this.limits[key];
      return [key, Number.isFinite(value) && input[key] !== undefined ? Math.max(min, Math.min(max, value)) : fallback];
    }));
  },
  calculate(input) {
    const state = this.normalize(input);
    const transfer = 8 * state.state / state.bandwidth;
    const restore = Math.max(0, transfer - state.wait);
    return { ...state, transfer, restore, delta: state.compute - restore,
      breakEvenBandwidth: 8 * state.state / (state.compute + state.wait) };
  }
};
