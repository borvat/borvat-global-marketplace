/** Four storefront destinations. Postal checks validate shape, never address deliverability. */
export const COUNTRIES = Object.freeze(["NL", "DE", "BE", "FR"]);
export const LANGUAGES = Object.freeze(["nl", "de", "fr", "en", "ar"]);
export const MARKETS = Object.freeze({
  NL: {
    language: "nl",
    postalExample: "1234 AB",
    postal: /^[1-9]\d{3}\s?[A-Z]{2}$/,
    testVat: 21,
  },
  DE: {
    language: "de",
    postalExample: "10115",
    postal: /^(?!00000)\d{5}$/,
    testVat: 19,
  },
  BE: {
    language: "nl",
    postalExample: "1000",
    postal: /^[1-9]\d{3}$/,
    testVat: 21,
  },
  FR: {
    language: "fr",
    postalExample: "75001",
    postal: /^(?!00000)\d{5}$/,
    testVat: 20,
  },
});
export const isCountry = (value) => COUNTRIES.includes(value);
export const isLanguage = (value) => LANGUAGES.includes(value);

export function marketFromParams(params) {
  const destination = params.get("country");
  const preferred = params.get("lang");
  const country = isCountry(destination) ? destination : "NL";
  const language = isLanguage(preferred)
    ? preferred
    : MARKETS[country].language;
  return { country, language, locale: language + "-" + country };
}

export function acceptsPostalCode(country, code) {
  return (
    isCountry(country) &&
    MARKETS[country].postal.test(code.trim().toUpperCase())
  );
}

// Cross-border shoppers can keep their phone number when they change shipping country.
export function acceptsPhone(phone, country) {
  if (!isCountry(country) || phone.trim().length > 30) return false;
  const number = phone.replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (number.startsWith("+")) {
    return /^(?:\+31[1-9]\d{8}|\+32[1-9]\d{7,8}|\+33[1-9]\d{8}|\+49[1-9]\d{5,12})$/.test(
      number,
    );
  }
  if (country === "DE") return /^0[1-9]\d{5,12}$/.test(number);
  if (country === "FR") return /^0[1-9]\d{8}$/.test(number);
  return /^0[1-9]\d{7,9}$/.test(number);
}
export function streetLine({ street, houseNumber, addition, country }) {
  const number = [houseNumber, addition].filter(Boolean).join(" ");
  return country === "FR" ? number + " " + street : street + " " + number;
}
