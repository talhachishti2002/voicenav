/**
 * Lightweight structured logger for VoiceNav across extension contexts.
 */
export function createLogger(scope) {
  const prefix = `[VoiceNav:${scope}]`;
  return {
    info: (...args) => console.info(prefix, ...args),
    warn: (...args) => console.warn(prefix, ...args),
    error: (...args) => console.error(prefix, ...args),
    debug: (...args) => console.debug(prefix, ...args)
  };
}
