// Check authored paths and React component/type names against Homeish conventions.
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.scss',
]);
const IGNORED_DIRECTORIES = new Set([
  '.git',
  '.next',
  'build',
  'coverage',
  'node_modules',
  'out',
  'playwright-report',
  'test-results',
]);
const ALLOWED_HIDDEN_DIRECTORIES = new Set([
  '.changeset',
  '.github',
  '.husky',
  '.vscode',
  '.well-known',
]);
const REACT_WRAPPERS = new Set(['forwardRef', 'lazy', 'memo']);
const KEBAB_CASE_PATH_NAME =
  /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/;

export function isKebabCaseFileName(name) {
  const extension = extname(name);
  return (
    CODE_EXTENSIONS.has(extension) &&
    KEBAB_CASE_PATH_NAME.test(name.slice(0, -extension.length))
  );
}

export function isKebabCaseDirectoryName(name) {
  if (ALLOWED_HIDDEN_DIRECTORIES.has(name)) return true;
  if (KEBAB_CASE_PATH_NAME.test(name)) return true;
  if (/^\([a-z0-9]+(?:-[a-z0-9]+)*\)$/.test(name)) return true;
  if (/^\[[^\[\]]+\]$/.test(name)) return true;
  if (/^\[\[\.\.\.[^\[\]]+\]\]$/.test(name)) return true;
  if (/^\[\.\.\.[^\[\]]+\]$/.test(name)) return true;
  if (/^@[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return true;
  if (/^_[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return true;
  if (/^(?:\(\.{1,3}\))+[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return true;
  return false;
}

function isFunctionLike(node) {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function reactWrapperName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return null;
}

function isReactCreateElementCall(expression) {
  if (ts.isIdentifier(expression)) return expression.text === 'createElement';
  return (
    ts.isPropertyAccessExpression(expression) &&
    expression.name.text === 'createElement' &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'React'
  );
}

function containsJsx(node, isRoot = true) {
  if (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  ) {
    return true;
  }
  if (ts.isCallExpression(node) && isReactCreateElementCall(node.expression)) {
    return true;
  }
  if (!isRoot && ts.isFunctionLike(node)) return false;
  return ts.forEachChild(node, (child) => containsJsx(child, false)) ?? false;
}

function isComponentInitializer(initializer) {
  if (isFunctionLike(initializer)) return containsJsx(initializer);
  if (!ts.isCallExpression(initializer)) return false;

  const wrapper = reactWrapperName(initializer.expression);
  if (!wrapper || !REACT_WRAPPERS.has(wrapper)) return false;
  if (wrapper === 'lazy') return true;
  return initializer.arguments.some(
    (argument) => isFunctionLike(argument) && containsJsx(argument),
  );
}

function lineNumber(sourceFile, node) {
  return (
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  );
}

export function findSourceNamingIssues(source, fileName) {
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const issues = [];
  const directCalls = new Set();
  const jsxTags = new Set();
  const declarations = [];

  function collectReferences(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      directCalls.add(node.expression.text);
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName)
    ) {
      jsxTags.add(node.tagName.text);
    }
    ts.forEachChild(node, collectReferences);
  }

  function collectDeclarations(node) {
    if (ts.isFunctionDeclaration(node) && node.body && containsJsx(node.body)) {
      declarations.push({
        name: node.name?.text,
        node,
        kind: 'component',
      });
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      isComponentInitializer(node.initializer)
    ) {
      declarations.push({
        name: node.name.text,
        node,
        kind: 'component',
      });
    } else if (
      (ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isClassDeclaration(node)) &&
      node.name
    ) {
      declarations.push({
        name: node.name.text,
        node,
        kind: 'type',
      });
    } else if (
      ts.isExportAssignment(node) &&
      (isFunctionLike(node.expression)
        ? containsJsx(node.expression)
        : isComponentInitializer(node.expression))
    ) {
      declarations.push({
        name: undefined,
        node,
        kind: 'component',
      });
    }
    ts.forEachChild(node, collectDeclarations);
  }

  collectReferences(sourceFile);
  collectDeclarations(sourceFile);

  for (const declaration of declarations) {
    const { kind, name, node } = declaration;
    if (name && PASCAL_CASE.test(name)) continue;
    if (
      kind === 'component' &&
      name &&
      directCalls.has(name) &&
      !jsxTags.has(name)
    ) {
      continue;
    }

    const expected =
      kind === 'component' ? 'PascalCase component' : 'PascalCase type';
    const actual = name ? `"${name}"` : 'unnamed default component';
    issues.push({
      fileName,
      line: lineNumber(sourceFile, node),
      message: `${actual} should be a ${expected}`,
    });
  }

  return issues;
}

async function inspectDirectory(root, directory, stats, issues) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));

  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    const relativePath = relative(root, fullPath).split(sep).join('/');

    if (entry.isDirectory()) {
      if (
        IGNORED_DIRECTORIES.has(entry.name) ||
        relativePath === 'supabase/.temp' // Supabase CLI local state.
      ) {
        continue;
      }
      stats.directories += 1;
      if (!isKebabCaseDirectoryName(entry.name)) {
        issues.push({
          fileName: relativePath,
          line: 1,
          message: `directory "${entry.name}" should use kebab-case or valid Next.js route syntax`,
        });
      }
      await inspectDirectory(root, fullPath, stats, issues);
      continue;
    }

    if (!entry.isFile() || !CODE_EXTENSIONS.has(extname(entry.name))) {
      continue;
    }

    stats.files += 1;
    if (!isKebabCaseFileName(entry.name)) {
      issues.push({
        fileName: relativePath,
        line: 1,
        message: `file "${entry.name}" should use lowercase kebab-case`,
      });
    }

    if (relativePath.startsWith('src/') && /\.(?:ts|tsx)$/.test(entry.name)) {
      const source = await readFile(fullPath, 'utf8');
      const sourceIssues = findSourceNamingIssues(source, relativePath);
      issues.push(...sourceIssues);
    }
  }
}

export async function checkRepositoryNaming(root = process.cwd()) {
  const stats = { files: 0, directories: 0 };
  const issues = [];
  await inspectDirectory(resolve(root), resolve(root), stats, issues);
  return { issues, stats };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : null;

if (invokedPath === import.meta.url) {
  const { issues, stats } = await checkRepositoryNaming();
  if (issues.length > 0) {
    console.error(
      `Naming convention check found ${issues.length} issue(s):\n${issues
        .map((issue) => `${issue.fileName}:${issue.line}: ${issue.message}`)
        .join('\n')}`,
    );
    process.exitCode = 1;
  } else {
    console.log(
      `Naming conventions passed (${stats.files} source files, ${stats.directories} directories).`,
    );
  }
}
