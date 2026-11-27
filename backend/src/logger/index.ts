import pino from 'pino'
import { config } from '../config'

/**
 * Shared pino logger instance.
 *
 * In development, uses pino-pretty for human-readable output.
 * In production, outputs NDJSON for log aggregation (Datadog, Loki, etc.).
 *
 * Sensitive fields (cookies, authorization headers, passwords, session tokens)
 * are strictly redacted to comply with security requirements.
 */
export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.body.password',
      'password',
      'password_hash',
      'sessionToken',
      'session_token',
      'session_token_hash',
      'github_access_token_enc',
    ],
    censor: '[REDACTED]',
  },
  ...(config.isProduction
    ? {
        // Production: raw NDJSON — fast and aggregator-friendly
        formatters: {
          level: (label: string) => ({ level: label }),
        },
        timestamp: pino.stdTimeFunctions.isoTime,
      }
    : {
        // Development: pretty-printed output via pino-pretty transport
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:HH:MM:ss',
            ignore: 'pid,hostname',
          },
        },
      }),
})
