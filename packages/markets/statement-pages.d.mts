export declare const statementScope: "test-settlement-pages-v1";
export declare const statementPageSize: 100;
export declare const statementPartsLimit: 5000;
export declare const statementRowLimit: 25000;
export declare const statementByteLimit: number;
export declare function statementContents(
  header: unknown,
  sizes: readonly number[],
  rows: readonly unknown[],
): string;
