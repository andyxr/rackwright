// Schema first, then check(). The schema is passed in so Node (fs) and Vite (JSON import) can each load it their way.
import Ajv2020 from 'ajv/dist/2020.js';
import { check } from './check.ts';
import type { Skin } from './types.ts';

export interface Result { schemaOk: boolean; errors: string[]; warnings: string[] }

export function makeValidator(schema: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const run = ajv.compile(schema);
  return (spec: unknown, older?: Skin | null): Result => {
    if (!run(spec)) {
      const errors = (run.errors ?? []).map(e => {
        const p = e.params as { unevaluatedProperty?: string; additionalProperty?: string };
        const extra = p.unevaluatedProperty ?? p.additionalProperty;
        return 'schema: ' + (e.instancePath || '/') + ' ' + e.message + (extra ? ' (' + extra + ')' : '');
      });
      return { schemaOk: false, errors, warnings: [] };
    }
    return { schemaOk: true, ...check(spec as Skin, older) };
  };
}
