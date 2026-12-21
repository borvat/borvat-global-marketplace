// Wire bounds of the local extended statement exercise. No pricing or
// transfer capability. The original complete-response cap is independent.
export const statementScope = "test-settlement-pages-v1";
export const statementPageSize = 100;
export const statementPartsLimit = 5000;
export const statementRowLimit = 25000;
export const statementByteLimit = 10 * 1024 * 1024;

// One ordered representation for browser verification and the server.
// A later server time is admissible only while this projection is current.
export function statementContents(header, sizes, rows) {
  return JSON.stringify([statementScope, header, sizes, rows]);
}
