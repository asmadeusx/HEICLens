export function fractionToNumber(v: string): number | null {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(v.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : 1;
  if (!b) return null;
  return a / b;
}

export function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

export function formatExifValue(k: string, v: string): string {
  switch (k) {
    case 'DateTimeOriginal':
      return v.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
    case 'ColorSpace':
      return v === '1' ? 'sRGB' : v;
    case 'FNumber': {
      const n = fractionToNumber(v);
      return n !== null ? `f/${trimNum(n)}` : v;
    }
    case 'FocalLength': {
      const n = fractionToNumber(v);
      return n !== null ? `${trimNum(n)} mm` : v;
    }
    case 'XResolution':
    case 'YResolution': {
      const n = fractionToNumber(v);
      return n !== null ? `${trimNum(n)} dpi` : v;
    }
    case 'ExposureTime': {
      const n = fractionToNumber(v);
      if (n !== null && n > 0 && n < 1) {
        const den = Math.round(1 / n);
        if (Math.abs(1 / den - n) < 0.001) return `1/${den} s`;
      }
      return /^[\d.,]+$/.test(v) ? `${v} s` : v;
    }
    default:
      return v;
  }
}
