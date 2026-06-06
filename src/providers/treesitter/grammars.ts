import { createTreeSitterProvider, type TreeSitterSpec } from './createProvider.js';
import type { LanguageProvider } from '../../lang/provider.js';

const python: TreeSitterSpec = {
  id: 'python',
  extensions: ['.py', '.pyi'],
  grammarFile: 'tree-sitter-python.wasm',
  symbolQuery: `
    (function_definition name: (identifier) @function)
    (class_definition name: (identifier) @class)
  `,
  importQuery: `
    (import_statement name: (dotted_name) @import)
    (import_from_statement module_name: (dotted_name) @import)
    (import_from_statement module_name: (relative_import) @import)
  `,
  exported: 'always',
};

const go: TreeSitterSpec = {
  id: 'go',
  extensions: ['.go'],
  grammarFile: 'tree-sitter-go.wasm',
  symbolQuery: `
    (function_declaration name: (identifier) @function)
    (method_declaration name: (field_identifier) @method)
    (type_declaration (type_spec name: (type_identifier) @type))
  `,
  importQuery: `
    (import_spec path: (interpreted_string_literal) @import)
  `,
  exported: 'capitalized',
};

const rust: TreeSitterSpec = {
  id: 'rust',
  extensions: ['.rs'],
  grammarFile: 'tree-sitter-rust.wasm',
  symbolQuery: `
    (function_item name: (identifier) @function)
    (struct_item name: (type_identifier) @class)
    (enum_item name: (type_identifier) @enum)
    (trait_item name: (type_identifier) @interface)
    (type_item name: (type_identifier) @type)
  `,
  importQuery: `
    (use_declaration argument: (scoped_identifier) @import)
    (use_declaration argument: (identifier) @import)
  `,
  exported: 'always',
};

/** Cross-language structural providers (tree-sitter). TS is handled separately. */
export const treeSitterProviders: LanguageProvider[] = [
  createTreeSitterProvider(python),
  createTreeSitterProvider(go),
  createTreeSitterProvider(rust),
];
