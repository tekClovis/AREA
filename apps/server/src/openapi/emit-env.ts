// Use temporary non-secret values for OpenAPI generation; real environment
// variables always take priority, and no .env is required.
if (
  !process.env.TOKEN_ENCRYPTION_KEYS &&
  !process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID
) {
  process.env.TOKEN_ENCRYPTION_KEYS = `openapi:${Buffer.alloc(32, 1).toString('base64')}`;
  process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'openapi';
}
