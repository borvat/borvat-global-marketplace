// The text signature and system font work with remote images disabled.
export const BRAND = {
  primary: "#101bb1",
  accent: "#ffdd49",
  ink: "#13151c",
  secondary: "#50566a",
} as const;

export const emailStyles = {
  h1: {
    fontSize: "26px",
    lineHeight: "1.2",
    letterSpacing: "-0.7px",
    fontWeight: "bold",
    color: BRAND.ink,
    margin: "8px 0 16px",
  },
  text: { fontSize: "16px", color: BRAND.ink, lineHeight: "1.5", margin: "0 0 16px" },
  button: {
    backgroundColor: BRAND.primary,
    color: "#ffffff",
    fontSize: "15px",
    fontWeight: "bold",
    borderRadius: "26px",
    padding: "14px 22px",
    textDecoration: "none",
    display: "inline-block",
  },
  small: { fontSize: "14px", color: BRAND.secondary, margin: "16px 0 0", lineHeight: "1.5" },
  link: { color: BRAND.primary, textDecoration: "underline" },
  code: {
    display: "inline-block",
    padding: "10px 18px",
    fontSize: "20px",
    letterSpacing: "4px",
    fontWeight: "bold",
    backgroundColor: "#eef3fd",
    borderRadius: "8px",
    color: BRAND.ink,
  },
} as const;
