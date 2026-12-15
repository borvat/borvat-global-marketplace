/** Only these business error identifiers and status codes are returned to test clients. */
export class CommerceError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.status = status;
  }
}
export const fail = (code, status) => {
  throw new CommerceError(code, status);
};
