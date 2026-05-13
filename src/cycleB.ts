/**
 * Intentional circular import with `cycleA` for dependency graph tooling.
 */
import { a } from "./cycleA";

export const b = 2;
export function sumFromB(): number {
  return b + a;
}
