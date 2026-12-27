import { describe, expect, it } from 'vitest';
import { computeUpgradedView, shouldApplyUpgrade, type PendingFullSwap } from './imageSwap';

describe('computeUpgradedView', () => {
  it('fits normally without a pending swap', () => {
    const v = computeUpgradedView(null, 2000, 1000, 800, 600);
    expect(v).toEqual({ mode: 'fit', scale: 0.4, panX: 0, panY: 0, fitScale: 0.4 });
  });

  it('switches to true 1:1 for explicit Original request', () => {
    const swap: PendingFullSwap = { mode: 'actual', scale: 0.5, panX: 40, panY: -20, oldW: 1000, oldH: 500 };
    const v = computeUpgradedView(swap, 4000, 2000, 800, 600);
    expect(v.mode).toBe('custom');
    expect(v.scale).toBe(1);
    expect(v.panX).toBe(0);
    expect(v.panY).toBe(0);
    expect(v.fitScale).toBeCloseTo(0.2);
  });

  it('preserves on-screen size and pan when preview is upgraded on zoom', () => {
    const swap: PendingFullSwap = { mode: 'preserve', scale: 2, panX: 15, panY: -8, oldW: 1000, oldH: 500 };
    const v = computeUpgradedView(swap, 2000, 1000, 800, 600);
    // full is twice as wide as preview, so relative scale halves
    expect(v.mode).toBe('custom');
    expect(v.scale).toBeCloseTo(1);
    expect(v.panX).toBe(15);
    expect(v.panY).toBe(-8);
    expect(v.fitScale).toBeCloseTo(0.4);
  });

  it('clamps preserved scale to allowed range', () => {
    const swap: PendingFullSwap = { mode: 'preserve', scale: 1000, panX: 0, panY: 0, oldW: 100, oldH: 100 };
    const v = computeUpgradedView(swap, 100, 100, 100, 100);
    expect(v.scale).toBe(32);
    const tiny: PendingFullSwap = { mode: 'preserve', scale: 0.0001, panX: 0, panY: 0, oldW: 100, oldH: 100 };
    const v2 = computeUpgradedView(tiny, 100, 100, 100, 100);
    expect(v2.scale).toBeGreaterThanOrEqual(0.25);
  });
});

describe('shouldApplyUpgrade', () => {
  it('rejects stale upgrade results after navigation or frame switch', () => {
    expect(shouldApplyUpgrade(1, 1, 'a.heic', 'a.heic', 0, 0)).toBe(true);
    expect(shouldApplyUpgrade(1, 2, 'a.heic', 'a.heic', 0, 0)).toBe(false);
    expect(shouldApplyUpgrade(1, 1, 'a.heic', 'b.heic', 0, 0)).toBe(false);
    expect(shouldApplyUpgrade(1, 1, 'a.heic', 'a.heic', 1, 0)).toBe(false);
    expect(shouldApplyUpgrade(1, 1, 'a.heic', 'a.heic', 0, 1)).toBe(false);
  });
});
