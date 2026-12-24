import { describe, expect, it } from 'vitest';

import { detectAvatarType } from './avatar-file';

const bytes = (...values: number[]) => new Uint8Array([...values, 0, 0, 0, 0]);

describe('detectAvatarType', () => {
  it('reconoce JPG, PNG y WebP por sus primeros bytes', () => {
    expect(detectAvatarType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(detectAvatarType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(detectAvatarType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe('image/webp');
  });

  it('rechaza cualquier otra cosa aunque el navegador diga que es imagen', () => {
    expect(detectAvatarType(bytes(0x50, 0x4b, 0x03, 0x04, 0x14))).toBeNull();
    expect(detectAvatarType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(detectAvatarType(new Uint8Array())).toBeNull();
  });
});
