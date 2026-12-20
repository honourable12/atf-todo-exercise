function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === "production";

const MIN_PROD_JWT_SECRET_LENGTH = 16;
const EXAMPLE_JWT_SECRETS = new Set(["change-me-dev-only"]);

export function checkJwtSecret(secret: string, prod: boolean): string {
  if (prod && (EXAMPLE_JWT_SECRETS.has(secret) || secret.length < MIN_PROD_JWT_SECRET_LENGTH)) {
    throw new Error(
      `JWT_SECRET is a placeholder or shorter than ${MIN_PROD_JWT_SECRET_LENGTH} characters — refusing to start in production`,
    );
  }
  return secret;
}

export const env = {
  isProd,
  databaseUrl: required("DATABASE_URL"),
  dbDriver: (process.env.DB_DRIVER ?? "tcp") as "tcp" | "http",
  dbPoolMax: Math.max(1, Number(process.env.DB_POOL_MAX) || 5),
  jwtSecret: checkJwtSecret(required("JWT_SECRET"), isProd),
  appSlug: process.env.APP_SLUG ?? "app",
  port: Number(process.env.PORT ?? 3000),
  apiPort: Number(process.env.API_PORT ?? 3001),
};
