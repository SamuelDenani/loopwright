/** `.loopwright/map.yml`: what onboarding learned about this repo. */
import { join } from 'node:path';
import { readYaml } from './files.mjs';

/** The map, or null before there is one. */
export const readMap = (root) => readYaml(join(root, '.loopwright/map.yml'));
