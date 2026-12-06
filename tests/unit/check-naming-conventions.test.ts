// Verify the repository naming check accepts framework conventions and catches regressions.
import { describe, expect, it } from 'vitest';
import {
  findSourceNamingIssues,
  isKebabCaseDirectoryName,
  isKebabCaseFileName,
} from '../../scripts/check-naming-conventions.mjs';

describe('repository naming conventions', () => {
  it('accepts kebab-case names and established file suffixes', () => {
    expect(isKebabCaseFileName('user-profile.tsx')).toBe(true);
    expect(isKebabCaseFileName('page.fixture.tsx')).toBe(true);
    expect(isKebabCaseFileName('database.types.ts')).toBe(true);
    expect(isKebabCaseFileName('UserProfile.tsx')).toBe(false);
    expect(isKebabCaseFileName('user_profile.tsx')).toBe(false);
  });

  it('accepts Next.js route syntax while rejecting inconsistent folder names', () => {
    expect(isKebabCaseDirectoryName('admin-settings')).toBe(true);
    expect(isKebabCaseDirectoryName('(admin)')).toBe(true);
    expect(isKebabCaseDirectoryName('[projectId]')).toBe(true);
    expect(isKebabCaseDirectoryName('(...)archive')).toBe(true);
    expect(isKebabCaseDirectoryName('UserSettings')).toBe(false);
    expect(isKebabCaseDirectoryName('admin_settings')).toBe(false);
  });

  it('flags lowercase JSX components and type names', () => {
    const issues = findSourceNamingIssues(
      `
        function residentCard() {
          return <article />;
        }
        export function Page() {
          return <residentCard />;
        }
        type residentProps = { name: string };
      `,
      'src/example.tsx',
    );

    expect(issues.map((issue) => issue.message)).toEqual([
      '"residentCard" should be a PascalCase component',
      '"residentProps" should be a PascalCase type',
    ]);
  });

  it('does not mistake directly called JSX render helpers for components', () => {
    const issues = findSourceNamingIssues(
      `
        function pageFailure() {
          return <p>Unavailable</p>;
        }
        export function Page() {
          return pageFailure();
        }
      `,
      'src/example.tsx',
    );

    expect(issues).toEqual([]);
  });

  it('does not mistake DOM element creation for React component output', () => {
    const issues = findSourceNamingIssues(
      `
        export function saveBlob(blob: Blob) {
          const anchor = document.createElement('a');
          return anchor;
        }
      `,
      'src/example.tsx',
    );

    expect(issues).toEqual([]);
  });

  it('checks components wrapped by React helpers and anonymous default exports', () => {
    const issues = findSourceNamingIssues(
      `
        const residentCard = memo(() => <article />);
        export default () => <main />;
      `,
      'src/example.tsx',
    );

    expect(issues.map((issue) => issue.message)).toEqual([
      '"residentCard" should be a PascalCase component',
      'unnamed default component should be a PascalCase component',
    ]);
  });
});
