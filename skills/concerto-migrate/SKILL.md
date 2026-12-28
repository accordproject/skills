---
name: concerto-migrate
description: Migrate Concerto models and JSON data across major Concerto versions. Use when upgrading a project's Concerto dependency, when a model uses deprecated syntax, or when JSON data fails validation after a model change. Covers namespace versioning, decorator changes, and import syntax shifts between Concerto 0.82 and 5.x.
license: Apache-2.0
metadata:
  version: 0.1.0
  author: accordproject
---

# concerto-migrate

Migrate [Concerto](https://github.com/accordproject/concerto) models and data between major versions.

## When to use

- Upgrading `@accordproject/concerto-core` across major versions
- A `.cto` file uses syntax that no longer parses
- JSON instances fail validation after a model upgrade

## Approach

1. **Detect the current version** from `package.json` and from CTO syntax markers (presence/absence of versioned namespaces, decorator syntax, etc.).
2. **Identify the target version** the user wants to reach.
3. **Apply migration rules** in order:
   - 0.82 → 1.0: namespace and type system overhaul
   - 1.0 → 2.0: decorator command sets; the CTO parser moves to `@accordproject/concerto-cto`
   - 2.0 → 3.0: versioned namespaces and imports (`namespace org.example@1.0.0`), still optional. Scalars arrive in 3.2
   - 3.0 → 4.0: versioned namespaces are required and wildcard imports are rejected; maps and import aliases are on by default; the `Concerto` class is removed; Node.js 22 or later
   - 4.0 → 5.0: model files usually need no changes. Deep imports (`.../dist/*`) export an object instead of the class, and the browser UMD bundles are gone
4. **Migrate data** where shapes changed — most JSON data carries over unchanged but `$class` values may need namespace-version suffixes.
5. **Run `concerto-validate`** after migration to confirm both model and data are consistent.

## Reference

- Concerto migration guides: [0.82 → 1.0](https://concerto.accordproject.org/docs/reference/migration/ref-migrate-concerto-0.82-1.0), [1.0 → 2.0](https://concerto.accordproject.org/docs/reference/migration/ref-migrate-concerto-1.0-2.0), [2.0 → 3.0](https://concerto.accordproject.org/docs/reference/migration/ref-migrate-concerto-2.0-3.0), [3.0 → 4.0](https://concerto.accordproject.org/docs/reference/migration/ref-migrate-concerto-3.0-4.0), [4.0 → 5.0](https://concerto.accordproject.org/docs/reference/migration/ref-migrate-concerto-4.0-5.0)
- Tracking issue: [accordproject/concerto#1224](https://github.com/accordproject/concerto/issues/1224)

## Out of scope

- Net-new model authoring → use `concerto-author`
