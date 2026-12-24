import { config } from "dotenv";
config({ override: process.env.NODE_ENV !== "production", quiet: true });
import { z } from "zod";
const port = z.coerce.number().int().min(1).max(65535);
const required = z.string().trim().min(1);
export const env = z
  .object({
    JWT_SECRET: z.string().min(48),
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: port,
    DB_HOST: required,
    DB_PORT: port,
    DB_USER: required,
    DB_PASSWORD: z.string(),
    DB_NAME: required,
    FRONTEND_URL: z.url({ protocol: /^https?$/ }),
    ADMIN_URL: z.url({ protocol: /^https?$/ }),
    ML_SERVICE_URL: z.url({ protocol: /^https?$/ }),
  })
  .parse(process.env);
