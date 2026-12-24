import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .default('postgresql://stoploss:stoploss@localhost:5432/stoploss?schema=public'),
  JWT_SECRET: z.string().min(8).default('dev-only-secret-change-me'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  NODE_ENV: z.string().default('development'),
});

export const config = envSchema.parse(process.env);
