import { describe, expect, it } from 'vitest';
import { formatExifValue, fractionToNumber, trimNum } from './exifFormat';

describe('fractionToNumber', () => {
  it('parses rational and integer values', () => {
    expect(fractionToNumber('28/10')).toBeCloseTo(2.8);
    expect(fractionToNumber('50')).toBe(50);
    expect(fractionToNumber(' 1/125 ')).toBeCloseTo(0.008);
  });
  it('rejects malformed values', () => {
    expect(fractionToNumber('abc')).toBeNull();
    expect(fractionToNumber('1/0')).toBeNull();
  });
});

describe('trimNum', () => {
  it('formats integers and one decimal', () => {
    expect(trimNum(2)).toBe('2');
    expect(trimNum(2.8)).toBe('2.8');
    expect(trimNum(2.0)).toBe('2');
  });
});

describe('formatExifValue', () => {
  it('formats date, aperture, focal length and dpi', () => {
    expect(formatExifValue('DateTimeOriginal', '2026:12:27 15:04:05')).toBe('2026-12-27 15:04:05');
    expect(formatExifValue('FNumber', '28/10')).toBe('f/2.8');
    expect(formatExifValue('FocalLength', '52/10')).toBe('5.2 mm');
    expect(formatExifValue('XResolution', '72/1')).toBe('72 dpi');
  });
  it('formats exposure time and color space', () => {
    expect(formatExifValue('ExposureTime', '1/125')).toBe('1/125 s');
    expect(formatExifValue('ExposureTime', '2')).toBe('2 s');
    expect(formatExifValue('ColorSpace', '1')).toBe('sRGB');
    expect(formatExifValue('ColorSpace', '65535')).toBe('65535');
  });
  it('keeps unknown values untouched', () => {
    expect(formatExifValue('Make', 'Apple')).toBe('Apple');
    expect(formatExifValue('FNumber', 'weird')).toBe('weird');
  });
});
