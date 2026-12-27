import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Template } from '@accordproject/cicero-core';
import { Factory, ModelManager, Serializer } from '@accordproject/concerto-core';
import { Parser } from '@accordproject/concerto-cto';
import { TemplateMarkTransformer } from '@accordproject/markdown-template';
import { TemplateArchiveProcessor } from '@accordproject/template-engine';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');
const RUNTIME_MODELS_DIR = path.resolve(__dirname, '../runtime-models');
const CICERO_RANGE = '^3.1.0';

export type ValidationStage = 'model' | 'data' | 'template' | 'logic-compile' | 'logic-runtime';

export interface TemplateArtifacts {
  name?: string;
  kind?: 'contract' | 'clause';
  modelCto: string;
  templateMarkdown?: string;
  sampleJson: unknown;
  requestJson?: unknown;
  logicTs?: string;
  extraModels?: string[];
}

export interface ValidationResult {
  ok: boolean;
  failedStage?: ValidationStage;
  error?: string;
  renderedMarkdown?: string;
  initResult?: unknown;
  triggerResult?: unknown;
}

export interface SkillExample {
  id: string;
  skill: string;
  name: string;
  dir: string;
  requires: { grammar: boolean; request: boolean; logic: boolean };
  artifacts: TemplateArtifacts;
}

const errorMessage = (err: unknown): string => {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return String(err);
};

const loadRuntimeModels = (modelManager: ModelManager, extraModels?: string[]): void => {
  if (fs.existsSync(RUNTIME_MODELS_DIR)) {
    for (const file of fs.readdirSync(RUNTIME_MODELS_DIR).filter((f) => f.endsWith('.cto')).sort()) {
      modelManager.addCTOModel(fs.readFileSync(path.join(RUNTIME_MODELS_DIR, file), 'utf8'), file, true);
    }
  }
  extraModels?.forEach((cto, idx) => modelManager.addCTOModel(cto, `extra-${idx}.cto`, true));
};

const createOfflineModelManager = (modelCto: string, extraModels?: string[]): ModelManager => {
  const modelManager = new ModelManager({ offline: true });
  loadRuntimeModels(modelManager, extraModels);
  modelManager.addCTOModel(modelCto, 'model.cto', true);
  modelManager.validateModelFiles();
  return modelManager;
};

/** Discovers and loads every example under `skills/<skill>/examples/<example>/`. */
export function loadSkillExamples(): SkillExample[] {
  const examples: SkillExample[] = [];
  for (const skillEntry of fs.readdirSync(SKILLS_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!skillEntry.isDirectory()) continue;
    const examplesDir = path.join(SKILLS_DIR, skillEntry.name, 'examples');
    if (!fs.existsSync(examplesDir)) continue;

    for (const exEntry of fs.readdirSync(examplesDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!exEntry.isDirectory()) continue;
      const dir = path.join(examplesDir, exEntry.name);
      const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
      const exists = (file: string) => fs.existsSync(path.join(dir, file));
      const hasGrammar = exists('grammar.tem.md');
      const hasRequest = exists('request.json');
      const hasLogic = exists('logic.ts');

      examples.push({
        id: `${skillEntry.name}/${exEntry.name}`,
        skill: skillEntry.name,
        name: exEntry.name,
        dir,
        requires: { grammar: hasGrammar, request: hasRequest, logic: hasLogic },
        artifacts: {
          name: exEntry.name,
          kind: 'contract',
          modelCto: read('model.cto'),
          templateMarkdown: hasGrammar ? read('grammar.tem.md') : undefined,
          sampleJson: JSON.parse(read('sample.json')) as unknown,
          requestJson: hasRequest ? (JSON.parse(read('request.json')) as unknown) : undefined,
          logicTs: hasLogic ? read('logic.ts') : undefined,
        },
      });
    }
  }
  return examples;
}

/** Validates Concerto CTO syntax, offline model imports, and `@template` presence. */
export function validateModel(modelCto: string, extraModels?: string[]): { ok: boolean; error?: string } {
  try {
    const ast = Parser.parse(modelCto) as { namespace: string };
    const mm = createOfflineModelManager(modelCto, extraModels);
    const declarations = [...mm.getConceptDeclarations(), ...mm.getAssetDeclarations()];
    const hasTemplate = declarations.some(
      (d) => d.getNamespace() === ast.namespace && Boolean(d.getDecorator('template')),
    );
    if (!hasTemplate) {
      return { ok: false, error: `Model '${ast.namespace}' must mark its root concept or asset with @template.` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Validates a JSON instance against a Concerto CTO model (`Serializer` with `validate: true`). */
export function validateInstance(
  modelCto: string,
  instanceJson: unknown,
  extraModels?: string[],
): { ok: boolean; error?: string } {
  try {
    const mm = createOfflineModelManager(modelCto, extraModels);
    const serializer = new Serializer(new Factory(mm), mm, { validate: true });
    serializer.fromJSON(instanceJson);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

function assembleTemplate(artifacts: TemplateArtifacts): Template {
  const pkg = {
    name: (artifacts.name ?? 'conformance-template').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: '1.0.0',
    accordproject: { template: artifacts.kind ?? 'contract', runtime: 'typescript', cicero: CICERO_RANGE },
  };
  const template = new Template(pkg, null, {}, artifacts.requestJson ?? null, null, { offline: true }, null);
  const mm = template.getModelManager();
  loadRuntimeModels(mm, artifacts.extraModels);
  mm.addCTOModel(artifacts.modelCto, 'model.cto', true);
  mm.validateModelFiles();
  template.setTemplate(artifacts.templateMarkdown ?? '');
  if (artifacts.logicTs?.trim()) {
    template.getLogicManager().addLogicFile(artifacts.logicTs, 'logic/logic.ts');
  }
  if (artifacts.sampleJson) {
    template.getMetadata().setSampleData(artifacts.sampleJson);
  }
  template.validate({ offline: true });
  return template;
}

/**
 * Runs deterministic offline validation across model, data, TemplateMark drafting,
 * TypeScript logic compilation, and sandboxed `init()`/`trigger()` execution.
 */
export async function validateTemplateArtifacts(
  artifacts: TemplateArtifacts,
  options?: { currentTime?: string },
): Promise<ValidationResult> {
  const modelCheck = validateModel(artifacts.modelCto, artifacts.extraModels);
  if (!modelCheck.ok) return { ok: false, failedStage: 'model', error: modelCheck.error };

  const sampleCheck = validateInstance(artifacts.modelCto, artifacts.sampleJson, artifacts.extraModels);
  if (!sampleCheck.ok) return { ok: false, failedStage: 'data', error: sampleCheck.error };

  if (artifacts.requestJson !== undefined) {
    const reqCheck = validateInstance(artifacts.modelCto, artifacts.requestJson, artifacts.extraModels);
    if (!reqCheck.ok) return { ok: false, failedStage: 'data', error: reqCheck.error };
  }

  let template: Template;
  let renderedMarkdown: string | undefined;
  try {
    template = assembleTemplate(artifacts);
    if (artifacts.templateMarkdown !== undefined) {
      new TemplateMarkTransformer().fromMarkdownTemplate(
        { content: artifacts.templateMarkdown },
        template.getModelManager(),
        artifacts.kind ?? 'contract',
      );
      const processor = new TemplateArchiveProcessor(template);
      renderedMarkdown = String(
        await processor.draft(artifacts.sampleJson, 'markdown', {}, options?.currentTime),
      );
    }
  } catch (err) {
    return { ok: false, failedStage: 'template', error: errorMessage(err) };
  }

  if (!artifacts.logicTs?.trim()) {
    return { ok: true, renderedMarkdown };
  }

  const processor = new TemplateArchiveProcessor(template);
  try {
    const compiled = await processor.compileLogic();
    const errors = (compiled['logic/logic.ts']?.errors ?? []).filter((e) => e.category === 1);
    if (errors.length > 0) {
      return { ok: false, failedStage: 'logic-compile', error: errors.map((e) => e.renderedMessage).join('\n') };
    }
  } catch (err) {
    return { ok: false, failedStage: 'logic-compile', error: errorMessage(err) };
  }

  try {
    const initResult = await processor.init(artifacts.sampleJson, options?.currentTime);
    const triggerResult =
      artifacts.requestJson !== undefined
        ? await processor.trigger(artifacts.sampleJson, artifacts.requestJson, initResult.state, options?.currentTime)
        : undefined;
    return { ok: true, renderedMarkdown, initResult, triggerResult };
  } catch (err) {
    return { ok: false, failedStage: 'logic-runtime', error: errorMessage(err) };
  }
}
