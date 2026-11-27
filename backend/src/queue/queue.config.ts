import Redis from 'ioredis'
import { config } from '../config'
import { logger } from '../logger'

/**
 * Creates an IORedis connection instance for BullMQ queue/worker.
 */
export function createRedisConnection(): Redis {
  const connection = new Redis(config.redis.url, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: false,
    connectTimeout: 3000,
    lazyConnect: true,
    retryStrategy(times) {
      // Stop infinite retry loops if Redis is not running or unreachable
      if (times > 3) {
        return null
      }
      return Math.min(times * 500, 2000)
    },
  })

  connection.on('error', (err) => {
    logger.warn({ err: err?.message }, 'Redis connection unavailable')
  })

  return connection
}
