// Test-wide env so config/env.ts parses without a .env file.
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5433/assets_test"
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-0123456789"
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-0123456789"
process.env.NODE_ENV ??= "test"

// Tests choose their own file storage; a developer's local .env (MEDIA_DRIVER=local) must not change them.
process.env.MEDIA_DRIVER = ""
