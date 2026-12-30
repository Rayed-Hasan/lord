// LORD IDE — Minimal JSON-schema validator for typed tool contracts (@lord/lifecycle)
// Intentionally small and dependency-free: enough for LORD's structured tool inputs.

import type { JsonSchema } from './types.js';

export class ToolInputValidationError extends Error {
  public readonly errors: string[];

  constructor(errors: string[]) {
    super(`Invalid tool input: ${errors.join('; ')}`);
    this.name = 'ToolInputValidationError';
    this.errors = errors;
  }
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
  const actual = typeOf(value);
  if (type === 'number') return actual === 'number' || actual === 'integer';
  if (type === 'integer') return actual === 'integer';
  return actual === type;
}

function validateValue(value: unknown, schema: JsonSchema, path: string, errors: string[]): void {
  if (schema.enum && !schema.enum.some((allowed) => JSON.stringify(allowed) === JSON.stringify(value))) {
    errors.push(`${path} must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(', ')}`);
    return;
  }

  const expected = schema.type ? (Array.isArray(schema.type) ? schema.type : [schema.type]) : [];
  if (expected.length > 0 && !expected.some((t) => matchesType(value, t))) {
    errors.push(`${path} must be ${expected.join(' | ')}, got ${typeOf(value)}`);
    return;
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path} must be at least ${schema.minLength} characters`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path} must be at most ${schema.maxLength} characters`);
    }
    if (schema.pattern) {
      try {
        if (!new RegExp(schema.pattern).test(value)) errors.push(`${path} does not match ${schema.pattern}`);
      } catch {
        errors.push(`${path} has an invalid schema pattern`);
      }
    }
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} must be <= ${schema.maximum}`);
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, index) => validateValue(item, schema.items!, `${path}[${index}]`, errors));
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (!(key in obj) || obj[key] === undefined) errors.push(`${path}.${key} is required`);
    }
    const properties = schema.properties ?? {};
    for (const [key, child] of Object.entries(obj)) {
      const childSchema = properties[key];
      if (childSchema) {
        validateValue(child, childSchema, path ? `${path}.${key}` : key, errors);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validateValue(child, schema.additionalProperties, path ? `${path}.${key}` : key, errors);
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key} is not allowed`);
      }
    }
  }
}

/** Validate `input` against a contract schema. Throws ToolInputValidationError. */
export function validateToolInput(schema: JsonSchema, input: unknown): Record<string, unknown> {
  const errors: string[] = [];
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ToolInputValidationError(['input must be an object']);
  }
  validateValue(input, schema, 'input', errors);
  if (errors.length > 0) throw new ToolInputValidationError(errors);
  return input as Record<string, unknown>;
}

/** Deterministic JSON stringify for approval fingerprints. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`)
    .join(',')}}`;
}
