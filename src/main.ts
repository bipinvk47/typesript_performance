import { sumFromA } from "./cycleA";
// Intentionally unused import (platform: unused import count)
import { neverUsedInMain } from "./helpers";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
  app.textContent = `fixture: ${String(sumFromA())}`;
}
