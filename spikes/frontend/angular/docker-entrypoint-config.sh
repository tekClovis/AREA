#!/bin/sh
# Writes the runtime config from the API_URL env var.
set -e
cat > /usr/share/nginx/html/config.js <<EOT
window.__APP_CONFIG__ = { apiUrl: "${API_URL:-http://localhost:8080}" };
EOT
