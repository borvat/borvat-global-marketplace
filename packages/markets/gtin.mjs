/** GS1 modulo-10 syntax only. No assignment or proprietor is inferred. */
export function gtinKey(value) {
  if (
    typeof value !== "string" ||
    !/^(?:\d{8}|\d{12,14})$/.test(value) ||
    /^0+$/.test(value)
  )
    return null;
  const digits = value.padStart(14, "0");
  let sum = 0;
  for (let i = 0; i < 14; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 3 : 1);
  return sum % 10 ? null : digits;
}
