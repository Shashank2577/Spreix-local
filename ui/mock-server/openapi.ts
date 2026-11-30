/**
 * Validates request and response bodies against docs/handoff/backend/openapi-native.yaml (JSON Schema 2020-12 via Ajv).
 * Used by the mock-server contract tests and by app-side integration tests, so the spec, the mock and the client code
 * cannot drift apart without a test failing.
 */
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

type Json = unknown;
interface Spec {
  paths: Record<string, Record<string, { operationId?: string; responses: Record<string, Json>; requestBody?: Json }>>;
  components: { responses: Record<string, Json>; schemas: Record<string, Json> };
}

export const spec = parse(readFileSync(new URL('../docs/handoff/backend/openapi-native.yaml', import.meta.url), 'utf8')) as Spec;

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(spec as object, 'spec');

/** Point every local `#/…` $ref at the registered root document so an extracted schema still resolves. */
function absolutize(node: Json): Json {
  if (Array.isArray(node)) return node.map(absolutize);
  if (node && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node as Record<string, Json>).map(([k, v]) => [k, k === '$ref' && typeof v === 'string' && v.startsWith('#/') ? `spec${v}` : absolutize(v)]),
    );
  }
  return node;
}

const resolve = (node: Json): Json => {
  const ref = (node as { $ref?: string } | null)?.$ref;
  if (!ref) return node;
  return ref.replace(/^#\//, '').split('/').reduce<Json>((acc, key) => (acc as Record<string, Json>)[key], spec);
};

export const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.entries(item)
    .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
    .map(([method, op]) => ({ path, method: method.toUpperCase(), operationId: op.operationId as string, op })),
);

export interface Verdict {
  ok: boolean;
  errors: string[];
}

const compiled = new Map<string, ReturnType<typeof ajv.compile>>();
const validatorFor = (key: string, schema: Json) => {
  let v = compiled.get(key);
  if (!v) compiled.set(key, (v = ajv.compile(absolutize(schema) as object)));
  return v;
};
const describe = (v: ReturnType<typeof ajv.compile>) => (v.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`);

export function validateResponse(operationId: string, status: number, body: Json): Verdict {
  const found = operations.find((o) => o.operationId === operationId);
  if (!found) return { ok: false, errors: [`unknown operationId ${operationId}`] };
  const documented = found.op.responses[String(status)];
  if (!documented) return { ok: false, errors: [`${operationId} answered ${status}, which the spec does not document`] };
  const response = resolve(documented) as { content?: Record<string, { schema: Json }> };
  const schema = response.content?.['application/json']?.schema;
  if (!schema) return { ok: body === undefined || body === null || body === '', errors: body ? [`${operationId} ${status} documents no JSON body but got one`] : [] };
  const v = validatorFor(`${operationId}:${status}`, schema);
  return { ok: Boolean(v(body)), errors: describe(v) };
}

export function validateRequest(operationId: string, body: Json, contentType = 'application/json'): Verdict {
  const found = operations.find((o) => o.operationId === operationId);
  const schema = (resolve(found?.op.requestBody) as { content?: Record<string, { schema: Json }> } | undefined)?.content?.[contentType]?.schema;
  if (!schema) return { ok: false, errors: [`${operationId} has no ${contentType} request schema`] };
  const v = validatorFor(`${operationId}:request`, schema);
  return { ok: Boolean(v(body)), errors: describe(v) };
}
