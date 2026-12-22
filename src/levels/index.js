import { Registry } from "../core/Registry.js";
import { christmasMazeLevel } from "./christmas-maze/index.js";

export const levelRegistry = new Registry("levels").registerAll([
  christmasMazeLevel
]);
