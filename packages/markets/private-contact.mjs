/** Conservative input check for public text, delivery instructions and test
 * conversations. It supplements isolation between audiences. Never use a
 * pattern match as permission to forward a buyer's message. */
export function hasContact(value) {
  if (typeof value !== "string" || value.length > 2000) return true;
  const text = value
    .normalize("NFKC")
    .replace(/[。｡]/gu, ".")
    .replace(/[\p{Cf}\u034f\ufe00-\ufe0f]/gu, "");
  if (
    /[@\p{Cc}]|(?:www\.|https?:\/\/|mailto:|tel:)|(?:\p{Nd}[\s()+./-]*){7}/iu.test(
      text,
    )
  )
    return true;
  if (
    /(?:%40|&#(?:0*64|x0*40);|&commat;)|(?:^|[^\p{L}\d-])[\p{L}\d-]{1,63}\.(?:nl|be|de|fr|eu|com|net|org|io|shop|store|me|link|test|invalid|online|info|app|biz|co|uk)(?![\p{L}\d-])/iu.test(
      text,
    )
  )
    return true;
  if (
    /(?:\[\s*|\(\s*|\{\s*)(?:at|at-sign|arrobase|arobase|apenstaartje|ät|آت|ات|dot|punt|punkt|point|نقطة)\s*[\])}]/iu.test(
      text,
    )
  )
    return true;
  return /(?:^|\s)(?:at|arrobase|arobase|apenstaartje|ät|آت|ات)\s+[\p{L}\d.-]+(?:\s+(?:dot|punt|punkt|point|نقطة)\s+|\s*[.]\s*)[\p{L}]{2,}/iu.test(
    text,
  );
}
