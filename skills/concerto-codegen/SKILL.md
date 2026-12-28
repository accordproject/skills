---
name: concerto-codegen
description: Generate code and schema artifacts from a Concerto .cto model. Use when the user has a model and wants TypeScript, Java, Go, JSON Schema, OpenAPI, GraphQL, PlantUML, or other supported outputs; when generated artifacts are stale relative to the model; or when wiring codegen into a build pipeline.
license: Apache-2.0
metadata:
  version: 0.1.0
  author: accordproject
---

# concerto-codegen

Generate downstream artifacts from [Concerto](https://github.com/accordproject/concerto) models using the Concerto CLI.

## When to use

- The user has a `.cto` model and wants types in another language
- Generated artifacts are out of date relative to the source model
- Setting up codegen as part of a build or CI pipeline

## Supported targets

`typescript`, `java`, `golang`, `jsonschema`, `openapi`, `graphql`, `plantuml`, `csharp`, `xmlschema`, `protobuf`, `markdown`, `mermaid`, `avro`, `odata`, `rust`, `vocabulary`

## Approach

1. **Confirm the target format** with the user.
2. **Pick an output directory** that matches project conventions (`src/generated/`, `gen/`, etc.).
3. **Invoke the CLI:**
   ```
   npx @accordproject/concerto-cli compile \
     --model <models...> \
     --target <target> \
     --output <dir>
   ```
4. **Wire it into the build** — install the CLI with `npm install --save-dev @accordproject/concerto-cli`, then add an npm script so artifacts stay in sync. The installed command is `concerto`:
   ```json
   "generate:types": "concerto compile --model model.cto --target typescript --output generated"
   ```
   CLI 4.2 exits with code 0 even when `compile` fails, so the build would carry on with the old files. Delete the output directory before each run: a failed run then leaves no files, and the next step that needs them stops the build. Only do this if the directory holds nothing but generated files.
5. **Decide on git tracking** — generated files are often `.gitignore`d but checked-in is acceptable; ask the user.

## Reference

- [Concerto CLI generate](https://github.com/accordproject/concerto-cli)
- Tracking issue: [accordproject/concerto#1225](https://github.com/accordproject/concerto/issues/1225)

## Out of scope

- Editing the source model → use `concerto-author`
- Validating instances → use `concerto-validate`
- Verifying generated artifacts compile/validate with real toolchains → use `codegen-verify`
