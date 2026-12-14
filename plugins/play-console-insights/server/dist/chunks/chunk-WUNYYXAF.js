// why: bundled CommonJS dependencies expect require, __dirname and __filename.
import { createRequire as __playInsightsCreateRequire } from 'node:module';
import { fileURLToPath as __playInsightsFileURLToPath } from 'node:url';
import { dirname as __playInsightsDirname } from 'node:path';
const require = __playInsightsCreateRequire(import.meta.url);
const __filename = __playInsightsFileURLToPath(import.meta.url);
const __dirname = __playInsightsDirname(__filename);
