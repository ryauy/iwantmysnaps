import { describe, it, expect } from 'vitest';
import { extractIdFromUrl, generateUniqueFilenames } from './utils';

describe('extractIdFromUrl', () => {
  it('should extract ID from valid URL', () => {
    const url = 'https://app.snapchat.com/d/12345678-1234-1234-1234-1234567890ab';
    expect(extractIdFromUrl(url)).toBe('12345678-1234-1234-1234-1234567890ab');
  });

  it('should extract ID from URL with query param', () => {
    const url = 'https://aws.amazon.com/path?mid=12345678-1234-1234-1234-1234567890ab&other=1';
    expect(extractIdFromUrl(url)).toBe('12345678-1234-1234-1234-1234567890ab');
  });

  it('should return null for invalid input', () => {
    expect(extractIdFromUrl(null)).toBeNull();
    expect(extractIdFromUrl(undefined)).toBeNull();
    expect(extractIdFromUrl('not-a-url')).toBeNull();
    expect(extractIdFromUrl('https://example.invalid/?uid=12345678-1234-1234-1234-1234567890ab')).toBeNull();
  });
});

describe('generateUniqueFilenames', () => {
  it('should generate unique filenames based on date', () => {
    const memories = [
      { 'Date': '2023-01-01T12:00:00Z', 'Media Type': 'Image' },
      { 'Date': '2023-01-01T12:00:00Z', 'Media Type': 'Video' }, // collision in time
      { 'Date': '2023-01-02T12:00:00Z', 'Media Type': 'Image' },
    ];
    const filenames = generateUniqueFilenames(memories, 'UTC');
    
    expect(filenames).toHaveLength(3);
    expect(filenames[0]).toBe('2023-01-01_12-00-00.jpg');
    // Collision handling: appends _1
    expect(filenames[1]).toBe('2023-01-01_12-00-00_1.mp4'); 
    expect(filenames[2]).toBe('2023-01-02_12-00-00.jpg');
  });

  it('should handle timezone correctly', () => {
    const memories = [
      { 'Date': '2023-01-01T12:00:00Z', 'Media Type': 'Image' },
    ];
    // UTC-5 (EST) -> 07:00:00
    const filenames = generateUniqueFilenames(memories, 'America/New_York');
    expect(filenames[0]).toBe('2023-01-01_07-00-00.jpg');
  });
});
