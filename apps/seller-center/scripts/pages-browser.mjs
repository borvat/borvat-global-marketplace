import { begin, go, record, review, shot } from "./browser-fixture.mjs";
import { pages } from "../src/app.js";
await review("seller-pages", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["ar", 390],
    ["de", 390],
    ["fr", 320],
    ["en", 1024],
    ["ar", 1440],
  ]) {
    await begin(language, width);
    for (const id of pages) {
      if (id !== "home") await go(id);
      await shot(id, {
        photo: [
          "home",
          "orders",
          "products",
          "invoices",
          "returns",
          "finance",
          "register",
        ].includes(id),
      });
    }
    record("all sections");
  }
});
