# Railway Two-Service Deployment Guide

## 🏗️ Architecture Overview

This setup deploys two independent Railway services:

```
┌─────────────────────┐    ┌─────────────────────┐
│   OAuth Service     │    │    MCP Service      │
│ (Railway Service 1) │◄───┤ (Railway Service 2) │
│                     │    │                     │
│ • Auth0 integration │    │ • MCP tools         │
│ • Token management  │    │ • OAuth validation  │
│ • Discovery endpoint│    │ • Resource serving  │
│ • /health endpoint  │    │ • /health endpoint  │
└─────────────────────┘    └─────────────────────┘
```

## 🚀 Step-by-Step Deployment

### Phase 1: Deploy OAuth Service

1. **Create OAuth Service in Railway**
   - Go to Railway dashboard
   - Click "New Project" → "Deploy from GitHub repo"
   - Select your repository
   - Name the service: `ts-book-oauth-server`

2. **Configure OAuth Service**
   - In Railway settings, rename `railway-oauth.toml` to `railway.toml`
   - Or manually configure:
     ```toml
     [build]
     builder = "DOCKERFILE"
     dockerfilePath = "Dockerfile.oauth"
     
     [deploy]
     startCommand = "npm run start:auth-server"
     healthcheckPath = "/health"
     ```

3. **Set OAuth Service Environment Variables**
   Copy from `.env.oauth-production`:
   ```
   NODE_ENV=production
   HOST=0.0.0.0
   DISABLE_LOGGING_COLORS=true
   AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
   AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
   AUTH0_CLIENT_SECRET=yQsEysyHxyasaWKS93D4UBuOEEKfMPJLaIJEqpjuXmJqAoCIPXWH362YvlcDGCZZG
   AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
   TOKEN_LIFETIME=3600
   REFRESH_TOKEN_LIFETIME=2592000
   SUPPORTED_SCOPES=openid,profile,email,mcp:access,mcp:tools
   OAUTH_DEV_MODE=false
   REQUIRE_CLIENT_AUTH=false
   ```

4. **Get OAuth Service URL**
   - Deploy the OAuth service
   - Note the Railway URL (e.g., `https://ts-book-oauth-server-production.up.railway.app`)

5. **Update OAuth Service Environment**
   Add these variables with the actual OAuth service URL:
   ```
   AUTH_SERVER_URL=https://ts-book-oauth-server-production.up.railway.app
   SERVER_BASE_URL=https://ts-book-oauth-server-production.up.railway.app
   OAUTH_ISSUER_URL=https://ts-book-oauth-server-production.up.railway.app
   ```

### Phase 2: Deploy MCP Service

1. **Create MCP Service in Railway**
   - Go to Railway dashboard
   - Click "New Project" → "Deploy from GitHub repo"
   - Select your repository
   - Name the service: `ts-book-mcp-server`

2. **Configure MCP Service**
   - In Railway settings, rename `railway-mcp.toml` to `railway.toml`
   - Or manually configure:
     ```toml
     [build]
     builder = "DOCKERFILE"
     dockerfilePath = "Dockerfile.mcp"
     
     [deploy]
     startCommand = "npm run start:mcp-server"
     healthcheckPath = "/health"
     ```

3. **Set MCP Service Environment Variables**
   Copy from `.env.mcp-production` and update URLs:
   ```
   NODE_ENV=production
   HOST=0.0.0.0
   DISABLE_LOGGING_COLORS=true
   ENABLE_OAUTH=true
   AUTH_SERVER_URL=https://ts-book-oauth-server-production.up.railway.app
   MCP_SERVER_URL=https://ts-book-mcp-server-production.up.railway.app/mcp
   AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
   AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
   AUTH0_CLIENT_SECRET=yQsEysyHxyasaWKS93D4UBuOEEKfMPJLaIJEqpjuXmJqAoCIPXWH362YvlcDGCZZG
   AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
   CONFIG_PATH=./books/structure.yaml
   OAUTH_DEV_MODE=false
   ```

4. **Get MCP Service URL**
   - Deploy the MCP service
   - Note the Railway URL (e.g., `https://ts-book-mcp-server-production.up.railway.app`)

### Phase 3: Update CORS Configuration

1. **Update OAuth Service CORS**
   Add MCP service URL to OAuth service environment:
   ```
   ALLOWED_ORIGINS=https://ts-book-oauth-server-production.up.railway.app,https://ts-book-mcp-server-production.up.railway.app
   ```

2. **Update MCP Service CORS**
   Add OAuth service URL to MCP service environment:
   ```
   ALLOWED_ORIGINS=https://ts-book-oauth-server-production.up.railway.app,https://ts-book-mcp-server-production.up.railway.app
   ```

### Phase 4: Configure Auth0

1. **Update Auth0 Application Settings**
   - Go to Auth0 Dashboard → Applications
   - Select your application
   - Update the following:

   **Allowed Callback URLs:**
   ```
   https://ts-book-oauth-server-production.up.railway.app/oauth/callback
   ```

   **Allowed Web Origins:**
   ```
   https://ts-book-oauth-server-production.up.railway.app,https://ts-book-mcp-server-production.up.railway.app
   ```

   **Allowed Origins (CORS):**
   ```
   https://ts-book-oauth-server-production.up.railway.app,https://ts-book-mcp-server-production.up.railway.app
   ```

## 🧪 Testing Your Deployment

### Test OAuth Service

1. **Health Check**
   ```bash
   curl https://ts-book-oauth-server-production.up.railway.app/health
   ```

2. **OAuth Discovery**
   ```bash
   curl https://ts-book-oauth-server-production.up.railway.app/.well-known/oauth-authorization-server
   ```

3. **Expected Response**
   ```json
   {
     "issuer": "https://ts-book-oauth-server-production.up.railway.app",
     "authorization_endpoint": "https://ts-book-oauth-server-production.up.railway.app/oauth/authorize",
     "token_endpoint": "https://ts-book-oauth-server-production.up.railway.app/oauth/token",
     "introspection_endpoint": "https://ts-book-oauth-server-production.up.railway.app/oauth/introspect"
   }
   ```

### Test MCP Service

1. **Health Check**
   ```bash
   curl https://ts-book-mcp-server-production.up.railway.app/health
   ```

2. **OAuth Protected Resource Metadata**
   ```bash
   curl https://ts-book-mcp-server-production.up.railway.app/.well-known/oauth-protected-resource
   ```

3. **Expected Response**
   ```json
   {
     "status": "healthy",
     "service": "Book MCP Resource Server",
     "oauth": {
       "enabled": true,
       "discoveryEndpoint": "/.well-known/oauth-protected-resource"
     },
     "book": {
       "title": "Getting Things Done",
       "author": "David Allen"
     }
   }
   ```

### Test Full Authentication Flow

1. **Get Authorization URL**
   ```bash
   curl "https://ts-book-oauth-server-production.up.railway.app/oauth/authorize?response_type=code&client_id=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf&scope=mcp:access&redirect_uri=https://ts-book-oauth-server-production.up.railway.app/oauth/callback"
   ```

2. **Test MCP Inspector**
   ```bash
   mcp-inspector https://ts-book-mcp-server-production.up.railway.app/mcp
   ```

## 🔧 Troubleshooting

### Common Issues

1. **OAuth Service Health Check Failing**
   - Check Auth0 environment variables
   - Verify AUTH_SERVER_URL points to itself
   - Check logs for Auth0 connection errors

2. **MCP Service Health Check Failing**
   - Verify AUTH_SERVER_URL points to OAuth service
   - Check if OAuth service is running
   - Verify MCP_SERVER_URL points to itself

3. **CORS Errors**
   - Ensure ALLOWED_ORIGINS includes both service URLs
   - Check Auth0 CORS configuration
   - Verify no trailing slashes in URLs

4. **Token Validation Errors**
   - Check Auth0 configuration matches between services
   - Verify introspection endpoint is accessible
   - Check token lifetime settings

### Debug Commands

```bash
# Check OAuth service logs
railway logs --service=ts-book-oauth-server

# Check MCP service logs
railway logs --service=ts-book-mcp-server

# Test OAuth discovery
curl -v https://ts-book-oauth-server-production.up.railway.app/.well-known/oauth-authorization-server

# Test MCP health
curl -v https://ts-book-mcp-server-production.up.railway.app/health
```

## 📋 Deployment Checklist

- [ ] OAuth service deployed and healthy
- [ ] MCP service deployed and healthy
- [ ] OAuth service URL updated in MCP service environment
- [ ] MCP service URL updated in OAuth service environment
- [ ] CORS configuration updated for both services
- [ ] Auth0 callback URLs updated
- [ ] Auth0 CORS configuration updated
- [ ] Both services return 200 on health checks
- [ ] OAuth discovery endpoint working
- [ ] MCP protected resource metadata working
- [ ] End-to-end authentication flow tested

## 🎯 Benefits of This Architecture

✅ **No Circular Dependencies**: OAuth service starts independently
✅ **Independent Scaling**: Scale each service based on load
✅ **Fault Isolation**: Issues in one service don't affect the other
✅ **Clear Separation**: Authentication vs. resource serving
✅ **Easier Debugging**: Isolated logs and metrics
✅ **Production Ready**: Follows OAuth 2.1 best practices

---

**This two-service architecture eliminates the startup issues and provides a robust, scalable foundation for your MCP OAuth deployment on Railway.**