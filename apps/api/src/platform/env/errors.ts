import { z } from 'zod';

export class EnvValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/**
 * Turn a validation issue into a message that describes the PROBLEM only.
 *
 * Zod's own messages embed the rejected value (for example
 * `received 'my-secret'`), which would write that value into crash logs. So we
 * build every message ourselves from the issue code, and fall back to a bare
 * "is invalid" for anything we do not explicitly recognise. Whitelisting like
 * this means a future Zod version cannot introduce a new leak.
 */
export const describeIssue = (issue: z.ZodIssue): string => {
  const name = issue.path.join('.') || '(root)';

  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      // `received` here is a type name ("undefined", "nan"), never the value.
      return issue.received === 'undefined'
        ? `${name}: is required`
        : `${name}: must be of type ${issue.expected}`;
    case z.ZodIssueCode.invalid_enum_value:
      return `${name}: must be one of: ${issue.options.join(', ')}`;
    case z.ZodIssueCode.invalid_string:
      return `${name}: must be a valid ${String(issue.validation)}`;
    case z.ZodIssueCode.too_small:
      return `${name}: must have at least ${String(issue.minimum)}`;
    case z.ZodIssueCode.too_big:
      return `${name}: must be at most ${String(issue.maximum)}`;
    case z.ZodIssueCode.not_multiple_of:
      return `${name}: must be a whole number`;
    case z.ZodIssueCode.custom:
      // Custom messages are static strings written in this file, never derived
      // from the input - so they are safe to surface.
      return `${name}: ${issue.message}`;
    default:
      return `${name}: is invalid`;
  }
};
