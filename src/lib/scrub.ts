// A failed database write puts the values in its message ("Failed query: … params: …"), and those can be someone's
// transcript. Crash reports must never include them. No imports, so `node --test` can run the tests.
export function scrubMessage(message: string): string {
  return message.replace(/\n?params:[\s\S]*$/, '\nparams: [removed]');
}
