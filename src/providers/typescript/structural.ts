import * as ts from 'typescript';
import type { CodeSymbol, FileAnalysis, ImportRef, SymbolKind } from '../../lang/provider.js';

function scriptKindFor(filePath: string): ts.ScriptKind {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (filePath.endsWith('.mts') || filePath.endsWith('.cts')) return ts.ScriptKind.TS;
  if (filePath.endsWith('.js') || filePath.endsWith('.cjs') || filePath.endsWith('.mjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function looksLikeFn(init: ts.Expression | undefined): boolean {
  return !!init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
}

/** Heuristic kind for a value binding: hook (useX) / component (PascalCase fn) / base. */
function classifyValue(
  name: string,
  base: 'function' | 'variable',
  init?: ts.Expression,
): SymbolKind {
  if (/^use[A-Z]/.test(name)) return 'hook';
  if (/^[A-Z]/.test(name) && (base === 'function' || looksLikeFn(init))) return 'component';
  return base;
}

function isExported(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

/**
 * Single-parse structural analysis of a TS/JS file: top-level symbols + imports
 * (including re-exports as import edges). No type checker, no project graph.
 */
export function analyzeTsFile(filePath: string, source: string): FileAnalysis {
  const sf = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    /*setParentNodes*/ true,
    scriptKindFor(filePath),
  );
  const lineAt = (pos: number): number => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const symbols: CodeSymbol[] = [];
  const imports: ImportRef[] = [];

  for (const stmt of sf.statements) {
    const line = lineAt(stmt.getStart(sf));

    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      symbols.push({
        name: stmt.name.text,
        kind: classifyValue(stmt.name.text, 'function'),
        line,
        exported: isExported(stmt),
      });
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      symbols.push({ name: stmt.name.text, kind: 'class', line, exported: isExported(stmt) });
    } else if (ts.isInterfaceDeclaration(stmt)) {
      symbols.push({ name: stmt.name.text, kind: 'interface', line, exported: isExported(stmt) });
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      symbols.push({ name: stmt.name.text, kind: 'type', line, exported: isExported(stmt) });
    } else if (ts.isEnumDeclaration(stmt)) {
      symbols.push({ name: stmt.name.text, kind: 'enum', line, exported: isExported(stmt) });
    } else if (ts.isVariableStatement(stmt)) {
      const exported = isExported(stmt);
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          symbols.push({
            name: decl.name.text,
            kind: classifyValue(decl.name.text, 'variable', decl.initializer),
            line: lineAt(decl.getStart(sf)),
            exported,
          });
        }
      }
    } else if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const names: string[] = [];
      const clause = stmt.importClause;
      if (clause?.name) names.push(clause.name.text);
      const nb = clause?.namedBindings;
      if (nb) {
        if (ts.isNamespaceImport(nb)) names.push(nb.name.text);
        else for (const el of nb.elements) names.push(el.name.text);
      }
      imports.push({
        specifier: stmt.moduleSpecifier.text,
        line,
        names,
        typeOnly: clause?.isTypeOnly ?? false,
      });
    } else if (
      ts.isExportDeclaration(stmt) &&
      stmt.moduleSpecifier &&
      ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      // Re-export `export { x } from './y'` is both an export and an import edge.
      const names: string[] = [];
      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          names.push(el.name.text);
          symbols.push({ name: el.name.text, kind: 'unknown', line, exported: true });
        }
      }
      imports.push({ specifier: stmt.moduleSpecifier.text, line, names, typeOnly: stmt.isTypeOnly });
    } else if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      // Local `export { a, b }` (no module specifier).
      for (const el of stmt.exportClause.elements) {
        symbols.push({ name: el.name.text, kind: 'unknown', line, exported: true });
      }
    }
  }

  return { symbols, imports };
}
