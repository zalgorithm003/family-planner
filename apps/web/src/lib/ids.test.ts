import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClientId } from './ids';

afterEach(() => vi.unstubAllGlobals());

describe('createClientId', () => {
  it('creates an ID when crypto.randomUUID is unavailable on an HTTP origin', () => {
    vi.stubGlobal('crypto', {});

    expect(createClientId()).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
  });
});
