import { describe, expect, it } from 'vitest';
import { randomBytes } from 'crypto';
import {
  assertSettingsSecret,
  decryptSecret,
  decryptWithAny,
  encryptSecret,
  settingsSecretProblem,
} from './settings';

describe('SETTINGS_SECRET in production', () => {
  it('is required in production and optional elsewhere', () => {
    expect(settingsSecretProblem({ NODE_ENV: 'production' })).toMatch(/not set/);
    expect(settingsSecretProblem({ NODE_ENV: 'production', SETTINGS_SECRET: 'short' })).toMatch(
      /16 or more/,
    );
    expect(
      settingsSecretProblem({ NODE_ENV: 'production', SETTINGS_SECRET: 'x'.repeat(32) }),
    ).toBeNull();
    expect(settingsSecretProblem({ NODE_ENV: 'development' })).toBeNull();
  });

  it('stops startup in production without it, naming the case but never the value', () => {
    expect(() => {
      assertSettingsSecret({ NODE_ENV: 'production', SETTINGS_SECRET: 'tooshort' });
    }).toThrow(/SETTINGS_SECRET is set but 8 characters/);
    expect(() => {
      assertSettingsSecret({ NODE_ENV: 'production', SETTINGS_SECRET: 'tooshort' });
    }).not.toThrow(/tooshort/);
  });
});

describe('decryptWithAny', () => {
  it('opens a value with whichever key it was saved under, and says which', () => {
    const current = randomBytes(32);
    const legacy = randomBytes(32);
    expect(decryptWithAny(encryptSecret('sk-a', current), [current, legacy])).toEqual({
      plain: 'sk-a',
      index: 0,
    });
    expect(decryptWithAny(encryptSecret('sk-b', legacy), [current, legacy])).toEqual({
      plain: 'sk-b',
      index: 1,
    });
    expect(decryptWithAny(encryptSecret('sk-c', randomBytes(32)), [current, legacy])).toBeNull();
  });
});

describe('settings secret encryption', () => {
  const key = randomBytes(32);
  it('round-trips and never stores the plain value', () => {
    const stored = encryptSecret('sk-test-1234567890', key);
    expect(stored).not.toContain('sk-test');
    expect(decryptSecret(stored, key)).toBe('sk-test-1234567890');
  });
  it('returns null for a wrong key or a tampered value', () => {
    const stored = encryptSecret('sk-test-1234567890', key);
    expect(decryptSecret(stored, randomBytes(32))).toBeNull();
    const [v, iv, , data] = stored.split(':');
    const tampered = [v, iv, randomBytes(16).toString('base64'), data].join(':');
    expect(decryptSecret(tampered, key)).toBeNull();
    expect(decryptSecret('garbage', key)).toBeNull();
  });
});
