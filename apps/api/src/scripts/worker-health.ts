import { isHealthFileFresh } from '../modules/ops/heartbeat/health-file.js';

/**
 * The health check of the worker's container (`deploy/compose.yaml`): exit 0 while the engine loop has finished a pass lately, 1
 * otherwise. It reads one file and nothing else: no environment, no database, nothing printed.
 */
process.exit(isHealthFileFresh(new Date()) ? 0 : 1);
