import type { Rule } from "eslint";
import type { Node } from "estree";
import { dirname, isAbsolute, posix, relative, resolve, sep } from "node:path";

/** Where a project keeps its source, routes, and import alias; set once per plugin. */
export interface Layout {
  /** The source root, relative to ESLint's cwd. */
  root: string;
  /** The route directory, relative to `root`. */
  app: string;
  /** The import prefix that resolves to `root`. */
  alias: string;
}

/** The layout's absolute source root and route directory for a linted file. */
export function directories(
  context: Rule.RuleContext,
  layout: Layout,
): { root: string; app: string } {
  const root = resolve(context.cwd, layout.root);

  return { root, app: resolve(root, layout.app) };
}

/** The route directory as messages show it, e.g. `src/app`. */
export function appPath(layout: Layout): string {
  return posix.join(layout.root, layout.app);
}

/** Split a path into `/`-separated segments, dropping empty ones. */
export function segments(path: string): string[] {
  return path
    .split(sep)
    .join("/")
    .split("/")
    .filter((part) => part && part !== ".");
}

/** A path relative to `base`, or undefined when it lies outside. */
export function inside(base: string, path: string): string | undefined {
  const rel = relative(base, path);

  return rel.startsWith("..") || isAbsolute(rel) ? undefined : rel;
}

/** A file name without its extensions: `models.d.ts` → `models`. */
export function stem(name: string): string {
  return name.split(".")[0]!;
}

/** The file an import specifier points at: relative to the linted file, or through the alias. */
export function resolveImport(
  context: Rule.RuleContext,
  source: string,
  layout: Layout,
): string | undefined {
  if (source.startsWith(".")) {
    return resolve(dirname(context.filename), source);
  }

  return source.startsWith(layout.alias)
    ? resolve(context.cwd, layout.root, source.slice(layout.alias.length))
    : undefined;
}

/** TypeScript's `import type` / `export type` markers, which estree doesn't model. */
interface Kinds {
  importKind?: string;
  exportKind?: string;
  specifiers?: Kinds[];
}

/** Whether TypeScript erases an import or re-export, so nothing is loaded at runtime. */
function erased(node: Kinds): boolean {
  const kind = (item: Kinds) =>
    item.importKind === "type" || item.exportKind === "type";

  return (
    kind(node) || (!!node.specifiers?.length && node.specifiers.every(kind))
  );
}

/** Call `check` with every string source of an import, re-export, and dynamic import. */
export function onImport(
  check: (node: Node, source: string, typeOnly: boolean) => void,
): Rule.RuleListener {
  const visit = (node: Node, source: unknown, parent?: object) => {
    if (typeof source === "string") {
      check(node, source, parent !== undefined && erased(parent as Kinds));
    }
  };

  return {
    ImportDeclaration: (node) => visit(node.source, node.source.value, node),
    ExportAllDeclaration: (node) => visit(node.source, node.source.value, node),
    ExportNamedDeclaration: (node) =>
      node.source && visit(node.source, node.source.value, node),
    ImportExpression: (node) =>
      node.source.type === "Literal" && visit(node.source, node.source.value),
  };
}
