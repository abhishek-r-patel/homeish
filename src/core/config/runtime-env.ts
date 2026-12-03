// Framework runtime facts kept in one build-safe configuration boundary.
export const runtimeEnvironment = {
  isDevelopment: process.env.NODE_ENV === 'development',
  isNodeRuntime: process.env.NEXT_RUNTIME === 'nodejs',
} as const;
