process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5433/assets_test"
process.env.DIRECT_URL = process.env.DATABASE_URL
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-0123456789"
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-0123456789"
process.env.NODE_ENV = "test"

// Tests choose their own file storage; a developer's local .env (MEDIA_DRIVER=local) must not change them.
process.env.MEDIA_DRIVER = ""
