// Validated routing configuration for the Next.js request proxy.
import { parseRoutingEnvironment } from './env-schema';

export const routingEnvironment = parseRoutingEnvironment(process.env);
