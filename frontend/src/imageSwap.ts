export interface PendingFullSwap {
  mode: 'actual' | 'preserve';
  scale: number;
  panX: number;
  panY: number;
  oldW: number;
  oldH: number;
}

export interface UpgradedView {
  mode: 'fit' | 'custom';
  scale: number;
  panX: number;
  panY: number;
  fitScale: number;
}

export function shouldApplyUpgrade(
  seq: number,
  currentSeq: number,
  path: string,
  currentPath: string | null,
  frame: number,
  currentFrame: number,
): boolean {
  return seq === currentSeq && path === currentPath && frame === currentFrame;
}

export function computeUpgradedView(
  swap: PendingFullSwap | null,
  newW: number,
  newH: number,
  stageW: number,
  stageH: number,
): UpgradedView {
  const fitScale = newW > 0 && newH > 0 && stageW > 0 && stageH > 0
    ? Math.min(stageW / newW, stageH / newH)
    : 1;
  if (!swap || swap.oldW <= 0 || swap.oldH <= 0) {
    return { mode: 'fit', scale: fitScale, panX: 0, panY: 0, fitScale };
  }
  if (swap.mode === 'actual') {
    return { mode: 'custom', scale: 1, panX: 0, panY: 0, fitScale };
  }
  const ratio = newW / swap.oldW;
  const scale = Math.min(Math.max(swap.scale / ratio, fitScale * 0.25), 32);
  return { mode: 'custom', scale, panX: swap.panX, panY: swap.panY, fitScale };
}
