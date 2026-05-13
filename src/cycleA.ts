/**
 * Intentional circular module references for madge / static graph demos.
 * Live bindings allow this pattern in ESM when values settle after init.
 */
import { b } from "./cycleB";

export const a = 1;
export function sumFromA(): number {
  return a + b;
}
