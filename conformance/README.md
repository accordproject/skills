# Skills Conformance Suite

Deterministic, offline verification for Accord Project Agent Skills (`accordproject/skills#10`), designed so the downstream on-demand eval runner (`accordproject/skills#11`) can reuse the same skill examples and validation helpers.

## What It Checks

1. **Skill examples (`skills/*/examples/*`):** Discovers every example linked from `SKILL.md` (`concerto-author`, `concerto-validate`, `template-author`) and validates CTO syntax/`@template`, JSON instances, TemplateMark drafting, TypeScript logic compilation, and deterministic execution.
2. **Rule-backed negative cases:** Verifies intentional failures tied to each documented rule (`optional` casing, `@template`, ISO-8601 `DateTime`, guarded optional properties, and type-only `./generated/<namespace>` imports).
3. **`SKILL.md` prose drift lint:** Flags known-bad legacy/drift patterns (`Optional` capitalized, `text/sample.md`, `*.feature`, outdated optional guidance, broken `examples/` links).

## Layout

```text
skills/
  concerto-author/examples/template-model/
  concerto-validate/examples/datetime-instance/
  template-author/examples/{optional-and-clauses,counter-logic}/
conformance/
  runtime-models/        # Minimal contract/runtime CTOs required offline for TemplateLogic
  src/validators.ts      # Exported validators + loadSkillExamples()
  tests/conformance.test.ts
```

## Running

```bash
npm ci
npm run typecheck
npm test
```

## Reusing in `#11`

Import `loadSkillExamples`, `validateTemplateArtifacts`, `validateModel`, `validateInstance`, `SkillExample`, `TemplateArtifacts`, and `ValidationResult` from `@accordproject/skills-conformance` (`./conformance/src/validators.ts`).
