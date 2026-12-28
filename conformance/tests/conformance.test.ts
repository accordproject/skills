import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  type TemplateArtifacts,
  type ValidationStage,
  loadSkillExamples,
  validateTemplateArtifacts,
} from '../src/validators.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = path.resolve(__dirname, '../../skills');
const FIXED_NOW = '2026-12-20T12:00:00.000Z';

describe('Accord Project Skills Conformance Suite', () => {
  const examples = loadSkillExamples();
  const skillsWithExamples = [...new Set(examples.map((e) => e.skill))];

  describe('Skill examples (skills/*/examples/*)', () => {
    it('discovers examples for concerto-author, concerto-validate, and template-author', () => {
      expect(skillsWithExamples).toEqual(
        expect.arrayContaining(['concerto-author', 'concerto-validate', 'template-author']),
      );
    });

    it.each(examples)('validates $id deterministically offline', async (example) => {
      const first = await validateTemplateArtifacts(example.artifacts, { currentTime: FIXED_NOW });
      const second = await validateTemplateArtifacts(example.artifacts, { currentTime: FIXED_NOW });

      expect(first.error).toBeUndefined();
      expect(first.ok).toBe(true);
      expect(first).toEqual(second);

      if (example.id === 'template-author/optional-and-clauses') {
        expect(first.renderedMarkdown).toContain('Summary for John Doe (8 chars)');
        expect(first.renderedMarkdown).toContain('Loyalty status: Gold.');
        expect(first.renderedMarkdown).toContain('Address: 1 Main Street, Boston, MA, USA');
        expect(first.renderedMarkdown).toContain('WIDGET-A (2)');
      }

      if (example.id === 'template-author/counter-logic') {
        expect(first.renderedMarkdown).toContain('Alice');
        const trigger = first.triggerResult as { result?: { newCount?: number } };
        expect(trigger.result?.newCount).toBe(2);
      }
    });

    it('renders the {{else}} branch in optional-and-clauses when optional field is omitted', async () => {
      const optionalExample = examples.find((e) => e.id === 'template-author/optional-and-clauses')!;
      const sample = { ...(optionalExample.artifacts.sampleJson as Record<string, unknown>) };
      delete sample.loyaltyStatus;

      const result = await validateTemplateArtifacts(
        { ...optionalExample.artifacts, sampleJson: sample },
        { currentTime: FIXED_NOW },
      );
      expect(result.ok).toBe(true);
      expect(result.renderedMarkdown).toContain('No loyalty status on file.');
    });

    it('links every example from its SKILL.md without broken paths', () => {
      for (const skill of skillsWithExamples) {
        const skillMd = fs.readFileSync(path.join(SKILLS_DIR, skill, 'SKILL.md'), 'utf8');
        const linkedPaths = [...skillMd.matchAll(/\]\((examples\/[^)]+)\)/g)].map((m) => m[1]);
        expect(linkedPaths.length).toBeGreaterThan(0);

        for (const relPath of linkedPaths) {
          expect(fs.existsSync(path.join(SKILLS_DIR, skill, relPath))).toBe(true);
        }
        for (const example of examples.filter((e) => e.skill === skill)) {
          expect(linkedPaths.some((p) => p.startsWith(`examples/${example.name}/`))).toBe(true);
        }
      }
    });
  });

  describe('SKILL.md drift lint', () => {
    const readSkill = (name: string) => fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
    const allSkills = fs
      .readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(SKILLS_DIR, entry.name, 'SKILL.md')))
      .map((entry) => entry.name)
      .sort();
    const nonMigrationSkills = allSkills.filter((name) => name !== 'template-migrate');

    it('uses lowercase optional (no capitalized Optional keyword) across non-migration skills', () => {
      for (const skill of nonMigrationSkills) {
        const pattern = skill === 'template-author' ? /`Optional`/ : /\bOptional\b/;
        expect(readSkill(skill), `${skill}/SKILL.md contains capitalized Optional`).not.toMatch(pattern);
      }
    });

    it('contains no legacy 0.22 or outdated optional/logic patterns across non-migration skills', () => {
      const bannedPatterns: Array<[string, RegExp]> = [
        ['legacy text/sample.md layout', /text\/sample\.md/i],
        ['legacy Cucumber *.feature tests', /\*\.feature|\bCucumber\b/i],
        ['outdated unguarded optional guidance', /don't wrap optional|shouldn't be wrapped/i],
        ['DateTime without .toISOString()', /\bnew Date\(\)(?!\.toISOString)/],
        ['runtime value import from ./generated/', /\bimport\s+(?!type\b)[^;\n]*['"]\.\/generated\//],
      ];
      for (const skill of nonMigrationSkills) {
        const content = readSkill(skill);
        for (const [label, regex] of bannedPatterns) {
          expect(content, `${skill}/SKILL.md matched: ${label}`).not.toMatch(regex);
        }
      }
    });

    it('template-migrate contains no outdated unguarded optional guidance', () => {
      expect(readSkill('template-migrate')).not.toMatch(/don't wrap optional|shouldn't be wrapped/i);
    });
  });

  describe('Rule-backed negative cases', () => {
    const cases: Array<{ rule: string; stage: ValidationStage; pattern: RegExp; artifacts: TemplateArtifacts }> = [
      {
        rule: 'concerto-author: CTO properties use lowercase `optional`, not capitalized `Optional`',
        stage: 'model',
        pattern: /Expected|Syntax|Parse/i,
        artifacts: {
          modelCto: `namespace org.acme.badopt@1.0.0\n@template\nconcept User { o String nickname Optional }`,
          sampleJson: { $class: 'org.acme.badopt@1.0.0.User' },
        },
      },
      {
        rule: 'concerto-author: root template declaration must have `@template` decorator',
        stage: 'model',
        pattern: /@template/i,
        artifacts: {
          modelCto: `namespace org.acme.notpl@1.0.0\nconcept Plain { o String title }`,
          sampleJson: { $class: 'org.acme.notpl@1.0.0.Plain', title: 'Test' },
        },
      },
      {
        rule: 'concerto-validate: `DateTime` properties require ISO-8601 `string` values in JSON instances',
        stage: 'data',
        pattern: /DateTime|Invalid|format|ISO|ValidationException/i,
        artifacts: {
          modelCto: `namespace org.acme.dt@1.0.0\n@template\nconcept Notice { o DateTime effectiveDate }`,
          sampleJson: { $class: 'org.acme.dt@1.0.0.Notice', effectiveDate: 'not-an-iso-datetime' },
        },
      },
      {
        rule: 'template-author: optional properties must be guarded with `{{#optional}}` or `{{#if}}`',
        stage: 'template',
        pattern: /Optional properties used without guards/i,
        artifacts: {
          modelCto: `namespace org.acme.opt@1.0.0\n@template\nconcept User { o String name\n o String nickname optional }`,
          templateMarkdown: 'Hello {{name}}, aka {{nickname}}!',
          sampleJson: { $class: 'org.acme.opt@1.0.0.User', name: 'Alice' },
        },
      },
      {
        rule: 'template-author: `logic.ts` must use `import type` for `./generated/<namespace>` (runtime enum imports fail)',
        stage: 'logic-runtime',
        pattern: /Failed to resolve module specifier|generated|ERR_UNSUPPORTED/i,
        artifacts: {
          modelCto: `namespace org.acme.enumfail@1.0.0
import org.accordproject.contract@0.2.0.Contract
import org.accordproject.runtime@0.2.0.{Request, Response}
enum CurrencyCode { o USD o EUR }
concept PaymentMeta { o String memo }
@template
asset PaymentContract extends Contract { o Double baseAmount }
transaction PaymentRequest extends Request { o Double multiplier }
transaction PaymentResponse extends Response { o Double total\n o CurrencyCode currency }`,
          templateMarkdown: 'Base: {{baseAmount}}',
          sampleJson: {
            $class: 'org.acme.enumfail@1.0.0.PaymentContract',
            contractId: 'c1',
            $identifier: 'c1',
            baseAmount: 100,
          },
          requestJson: {
            $class: 'org.acme.enumfail@1.0.0.PaymentRequest',
            $timestamp: FIXED_NOW,
            multiplier: 2,
          },
          logicTs: `import type { IPaymentContract, IPaymentRequest } from './generated/org.acme.enumfail@1.0.0';
import { CurrencyCode } from './generated/org.acme.enumfail@1.0.0';
class BadLogic extends TemplateLogic<IPaymentContract> {
  async trigger(data: IPaymentContract, request: IPaymentRequest): Promise<TriggerResponse> {
    return {
      result: {
        $class: 'org.acme.enumfail@1.0.0.PaymentResponse',
        $timestamp: request.$timestamp ?? new Date().toISOString(),
        total: data.baseAmount * request.multiplier,
        currency: CurrencyCode.USD,
      },
    };
  }
}
export default BadLogic;`,
        },
      },
    ];

    it.each(cases)('backs up "$rule"', async ({ stage, pattern, artifacts }) => {
      const result = await validateTemplateArtifacts(artifacts, { currentTime: FIXED_NOW });
      expect(result.ok).toBe(false);
      expect(result.failedStage).toBe(stage);
      expect(result.error).toMatch(pattern);
    });
  });
});
