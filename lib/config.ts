// configuration values - can be overridden via environment variables

export const config = {
  // concurrency limit for processing memories
  concurrency: 5,
  
  // session cleanup - sessions older than this (ms) will be cleaned up
  // default: 1 hour (was 10 minutes)
  sessionMaxAgeMs: 60 * 60 * 1000,
  
  // max upload size in bytes (default: 5GB)
  maxUploadSize: 5 * 1024 * 1024 * 1024,
  
  // download timeout in milliseconds (default: 60s for large files)
  downloadTimeoutMs: 60000,
};
