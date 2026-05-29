export const config = {
  port: parseInt(process.env.PORT ?? '3230', 10),

  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    database: process.env.DB_NAME ?? 'order_db',
    user: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? 'accessSecret',
  },

  orderRateLimitMinutes: parseInt(process.env.ORDER_RATE_LIMIT_MINUTES ?? '1', 10),

  catalogUrl: process.env.CATALOG_URL ?? 'http://localhost:3220',
  internalToken: process.env.INTERNAL_TOKEN ?? 'internalToken',
};
