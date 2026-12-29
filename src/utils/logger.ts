const REDACTED = '[REDACTED]';

const SENSITIVE_KEY_REGEX =
  /^(?:data|body|header|headers|cookie|cookies|authorization|privatedata|extendeddata|alljsonresponse|signatures?|appsignature|appsecret|secret|password|passwd|token|accesstoken|refreshtoken|apikey|credentials?|.*_plain)$/i;

/**
 * Recursively redact sensitive attestation payloads, credentials, and tokens
 * before emitting optional diagnostic logs.
 */
export function redactSensitiveData(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_REGEX.test(key)) {
      output[key] = REDACTED;
    } else {
      output[key] = redactSensitiveData(val, seen);
    }
  }
  return output;
}

export interface SdkLogger {
  debug(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  time(label: string): void;
  timeEnd(label: string): void;
}

/* eslint-disable no-console */
export function createSdkLogger(isDebugEnabled: () => boolean): SdkLogger {
  return {
    debug(message: string, ...args: unknown[]) {
      if (!isDebugEnabled()) {
        return;
      }
      console.log(message, ...args.map((arg) => redactSensitiveData(arg)));
    },
    warn(message: string, ...args: unknown[]) {
      if (!isDebugEnabled()) {
        return;
      }
      console.warn(message, ...args.map((arg) => redactSensitiveData(arg)));
    },
    error(message: string, ...args: unknown[]) {
      if (!isDebugEnabled()) {
        return;
      }
      console.error(message, ...args.map((arg) => redactSensitiveData(arg)));
    },
    time(label: string) {
      if (!isDebugEnabled()) {
        return;
      }
      console.time(label);
    },
    timeEnd(label: string) {
      if (!isDebugEnabled()) {
        return;
      }
      console.timeEnd(label);
    },
  };
}
/* eslint-enable no-console */
