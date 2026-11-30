// Schema first, then check(). The schema is passed in so Node (fs) and Vite (JSON import) can each load it their way.
import Ajv2020 from 'ajv/dist/2020.js';
import { check } from './check.ts';
import type { Skin } from './types.ts';
import type { Library } from './library.ts';

export interface Result { schemaOk: boolean; errors: string[]; warnings: string[] }

function compile(schema: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const run = ajv.compile(schema);
  return (v: unknown): string[] | null => {
    if (run(v)) return null;
    return (run.errors ?? []).map(e => {
      const p = e.params as { unevaluatedProperty?: string; additionalProperty?: string };
      const extra = p.unevaluatedProperty ?? p.additionalProperty;
      return 'schema: ' + (e.instancePath || '/') + ' ' + e.message + (extra ? ' (' + extra + ')' : '');
    });
  };
}

/** Validates a skin; lib is its component library (already validated with makeLibraryValidator), if any. */
export function makeValidator(schema: object) {
  const run = compile(schema);
  return (spec: unknown, older?: Skin | null, lib?: Library | null): Result => {
    const errors = run(spec);
    if (errors) return { schemaOk: false, errors, warnings: [] };
    return { schemaOk: true, ...check(spec as Skin, older, lib) };
  };
}

/** Schema check of a component library file (schema/components.schema.json). */
export function makeLibraryValidator(schema: object) {
  const run = compile(schema);
  return (lib: unknown): string[] => run(lib) ?? [];
}
