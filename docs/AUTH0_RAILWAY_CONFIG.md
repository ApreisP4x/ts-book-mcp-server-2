# Auth0 Configuration for Railway Deployment

This guide explains how to configure Auth0 for your Railway-deployed MCP OAuth server.

## Overview

When deploying to Railway, your localhost URLs change to Railway-provided URLs. Auth0 needs to be updated to allow these new URLs for OAuth callbacks and CORS.

## Required Auth0 Updates

### 1. Application Settings

Go to your Auth0 Dashboard → Applications → Your MCP Application

### 2. Update Allowed Callback URLs

**Before (Development):**
```
http://localhost:3001/oauth/callback
```

**After (Railway):**
```
https://your-oauth-server.up.railway.app/oauth/callback
http://localhost:3001/oauth/callback
```

**Note:** Keep localhost for local development alongside Railway URL.

### 3. Update Allowed Web Origins

**Before (Development):**
```
http://localhost:3000
http://localhost:3001
```

**After (Railway):**
```
https://your-oauth-server.up.railway.app
https://your-mcp-server.up.railway.app
http://localhost:3000
http://localhost:3001
```

### 4. Update Allowed Origins (CORS)

**Before (Development):**
```
http://localhost:3000
http://localhost:3001
```

**After (Railway):**
```
https://your-oauth-server.up.railway.app
https://your-mcp-server.up.railway.app
http://localhost:3000
http://localhost:3001
```

## Environment Variables for Railway

### OAuth Authorization Server

Set these in Railway dashboard for your OAuth server:

```bash
# Auth0 Configuration
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=your-secret-here  # Set this securely in Railway
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/

# Server Configuration
NODE_ENV=production
AUTH_SERVER_HOST=0.0.0.0
AUTH_SERVER_URL=https://your-oauth-server.up.railway.app
OAUTH_DEV_MODE=false

# CORS
ALLOWED_ORIGINS=https://your-oauth-server.up.railway.app,https://your-mcp-server.up.railway.app
```

### MCP Resource Server

Set these in Railway dashboard for your MCP server:

```bash
# Auth0 Configuration (same as OAuth server)
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=your-secret-here  # Set this securely in Railway
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/

# Server Configuration
NODE_ENV=production
HOST=0.0.0.0
ENABLE_OAUTH=true
AUTH_SERVER_URL=https://your-oauth-server.up.railway.app
MCP_SERVER_URL=https://your-mcp-server.up.railway.app/mcp
OAUTH_DEV_MODE=false

# CORS
ALLOWED_ORIGINS=https://your-oauth-server.up.railway.app,https://your-mcp-server.up.railway.app
```

## Security Considerations

### 1. Client Secret Management

- **Never commit** `AUTH0_CLIENT_SECRET` to your repository
- Set it directly in Railway's environment variables dashboard
- Use different secrets for development and production if needed

### 2. Domain Validation

- Only add your actual Railway domains to Auth0
- Don't use wildcards in production
- Keep localhost URLs only for development

### 3. HTTPS Enforcement

- Railway provides HTTPS by default
- Ensure all Auth0 URLs use HTTPS in production
- Update `AUTH0_AUDIENCE` if it needs to match your domain

## Testing the Configuration

### 1. Verify Auth0 Settings

Test that Auth0 recognizes your domains:
```bash
# Should not show CORS errors
curl -H "Origin: https://your-oauth-server.up.railway.app" \
     https://dev-hucvrh1e7wf8sga1.us.auth0.com/.well-known/jwks.json
```

### 2. Test OAuth Discovery

```bash
# Should return OAuth metadata
curl https://your-oauth-server.up.railway.app/.well-known/oauth-authorization-server
```

### 3. Test MCP Discovery

```bash
# Should return protected resource metadata
curl https://your-mcp-server.up.railway.app/.well-known/oauth-protected-resource
```

### 4. Test with MCP Inspector

```bash
# Should complete full OAuth flow
mcp-inspector https://your-mcp-server.up.railway.app/mcp
```

## Troubleshooting

### Common Issues

1. **CORS Errors**
   - Check Auth0 "Allowed Origins (CORS)" includes your Railway URLs
   - Verify `ALLOWED_ORIGINS` environment variable in both services

2. **Callback URL Errors**
   - Ensure Auth0 "Allowed Callback URLs" includes your OAuth server URL
   - Check the URL format: `https://your-oauth-server.up.railway.app/oauth/callback`

3. **Token Validation Errors**
   - Verify `AUTH0_AUDIENCE` matches between Auth0 and your servers
   - Check that `AUTH0_DOMAIN` is correct in all services

4. **Service Communication Errors**
   - Ensure `AUTH_SERVER_URL` in MCP server points to OAuth server Railway URL
   - Check that both services are deployed and running

### Debug Commands

```bash
# Check service health
curl https://your-oauth-server.up.railway.app/health
curl https://your-mcp-server.up.railway.app/health

# Check OAuth metadata
curl https://your-oauth-server.up.railway.app/.well-known/oauth-authorization-server | jq

# Check MCP metadata  
curl https://your-mcp-server.up.railway.app/.well-known/oauth-protected-resource | jq

# Test client registration
curl -X POST https://your-oauth-server.up.railway.app/register \
  -H "Content-Type: application/json" \
  -d '{"client_name":"Test Client","redirect_uris":["http://localhost:8080/callback"]}'
```

## Helper Scripts

Use the provided helper scripts to generate correct configurations:

```bash
# Generate environment variables for Railway
npm run railway:env

# Full deployment helper
npm run railway:deploy
```

---

**Important:** Always test the complete OAuth flow after updating Auth0 configuration to ensure everything works correctly.