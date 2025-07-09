# Simple Railway Deployment

## 🚀 3 Easy Steps

### 1. Copy Environment Variables to Railway

Go to your Railway dashboard and add these environment variables:

```
NODE_ENV=production
HOST=0.0.0.0
ENABLE_OAUTH=true
AUTH_SERVER_URL=https://ts-book-mcp-server-typescript.up.railway.app
MCP_SERVER_URL=https://ts-book-mcp-server-typescript.up.railway.app/mcp
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=yQsEysyHxyasaWKS93D4UBuOEEKfMPJLaIJEqpjuXmJqAoCIPXWH362YvlcDGCZZG
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
OAUTH_DEV_MODE=false
ALLOWED_ORIGINS=https://ts-book-mcp-server-typescript.up.railway.app
```

### 2. Update Auth0 Settings

In your Auth0 dashboard, update these settings:

**Allowed Callback URLs:**
```
https://ts-book-mcp-server-typescript.up.railway.app/oauth/callback
```

**Allowed Web Origins:**
```
https://ts-book-mcp-server-typescript.up.railway.app
```

**Allowed Origins (CORS):**
```
https://ts-book-mcp-server-typescript.up.railway.app
```

### 3. Deploy

Your Railway service should automatically deploy with these settings.

## ✅ Test Your Deployment

```bash
# Health check
curl https://ts-book-mcp-server-typescript.up.railway.app/health

# OAuth metadata
curl https://ts-book-mcp-server-typescript.up.railway.app/.well-known/oauth-authorization-server

# Test with MCP Inspector
mcp-inspector https://ts-book-mcp-server-typescript.up.railway.app/mcp
```

## 🔧 If You Want to Disable OAuth (Even Simpler)

Just change this in Railway:
```
ENABLE_OAUTH=false
```

Then you can connect directly without authentication.

---

**That's it!** One service, simple configuration, works perfectly.