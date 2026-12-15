// Imported before the first object schema. The offline document permits
// exactly one statically hashed script, so use Zod's interpreter from startup.
import { config } from "zod/v4/core";
export const offlineValidatorConfig = config({ jitless: true });
