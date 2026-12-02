// Verify device theme choices and the guard/housekeeping first-load rule.
import { describe, expect, it } from 'vitest';
import {
  isThemePreference,
  isGateSurface,
  readThemeCookie,
  resolveTheme,
} from '../../src/core/theme';

describe('device theme preference', () => {
  it('accepts only the three documented choices', () => {
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('midnight')).toBe(false);
    expect(isThemePreference(null)).toBe(false);
  });

  it('reads only a valid first-party theme cookie', () => {
    expect(readThemeCookie('other=value; homeish-theme=dark')).toBe('dark');
    expect(readThemeCookie('homeish-theme=system; another=value')).toBe(
      'system',
    );
    expect(readThemeCookie('homeish-theme=midnight')).toBe('system');
  });

  it('starts guard and housekeeping routes in light without a saved choice', () => {
    expect(isGateSurface('/guard')).toBe(true);
    expect(isGateSurface('/housekeeping/stock')).toBe(true);
    expect(isGateSurface('/resident')).toBe(false);
    expect(resolveTheme('system', true, '/guard/visitors')).toBe('light');
    expect(resolveTheme('system', true, '/housekeeping/stock')).toBe('light');
  });

  it('follows the phone elsewhere and honours an explicit saved choice', () => {
    expect(resolveTheme('system', true, '/resident')).toBe('dark');
    expect(resolveTheme('system', false, '/resident')).toBe('light');
    expect(resolveTheme('dark', false, '/guard')).toBe('dark');
    expect(resolveTheme('light', true, '/resident')).toBe('light');
  });
});
