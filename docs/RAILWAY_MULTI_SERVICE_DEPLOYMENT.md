# Railway Multi-Service Deployment Guide

This guide explains how to deploy your MCP OAuth server as **two separate Railway services** for better scalability and separation of concerns.

## Architecture Overview

```
┌─────────────────────┐    ┌─────────────────────┐
│   OAuth Service     │    │    MCP Service      │
│   (Port assigned    │◄───┤  (Port assigned     │
│    by Railway)      │    │    by Railway)      │
│                     │    │                     │
│ ▪ Auth0 integration │    │ ▪ MCP tools         │
│ ▪ Client registration│    │ ▪ OAuth protection  │
│ ▪ Token management  │    │ ▪ Resource serving  │
│ ▪ PKCE validation   │    │ ▪ Health checks     │
└─────────────────────┘    └─────────────────────┘
          │                           │
          └─────────────────────────────┘
                   Auth0 Provider
```

## Prerequisites

1. **Railway CLI** installed: `npm install -g @railway/cli`
2. **Railway account** and logged in: `railway login`
3. **Auth0 application** configured
4. **Built project**: `npm run build`

## Step-by-Step Deployment

### Step 1: Create Railway Project

1. Navigate to your project directory
2. Initialize Railway project:
   ```bash
   railway login
   railway init
   ```

### Step 2: Deploy OAuth Authorization Server

#### Create OAuth Service
1. In Railway dashboard, create a new service in your project
2. Name it: `oauth-auth-server`
3. Connect it to your GitHub repository

#### Configure OAuth Service
1. **Start Command**: `npm run start:auth-server`
2. **Health Check Path**: `/health`
3. **Environment Variables**: Copy from `.env.oauth-service` file

**Required Environment Variables:**
```bash
NODE_ENV=production
HOST=0.0.0.0
AUTH_SERVER_URL=https://YOUR_OAUTH_SERVICE_URL
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=your-secret-here
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
OAUTH_DEV_MODE=false
SERVER_TYPE=oauth
```

#### Get OAuth Service URL
After deployment, note the Railway-assigned URL:
- Example: `https://oauth-auth-server-production-abc123.up.railway.app`

### Step 3: Deploy MCP Resource Server

#### Create MCP Service
1. In the same Railway project, add a new service
2. Name it: `mcp-resource-server`
3. Connect it to the same GitHub repository

#### Configure MCP Service
1. **Start Command**: `npm run start:mcp-server`
2. **Health Check Path**: `/health`
3. **Environment Variables**: Copy from `.env.mcp-service` file

**Required Environment Variables:**
```bash
NODE_ENV=production
HOST=0.0.0.0
ENABLE_OAUTH=true
AUTH_SERVER_URL=https://YOUR_OAUTH_SERVICE_URL
MCP_SERVER_URL=https://YOUR_MCP_SERVICE_URL/mcp
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=your-secret-here
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
OAUTH_DEV_MODE=false
SERVER_TYPE=mcp
```

#### Get MCP Service URL
After deployment, note the Railway-assigned URL:
- Example: `https://mcp-resource-server-production-xyz789.up.railway.app`

### Step 4: Update Environment Variables

Once both services are deployed:

1. **Update OAuth Service** environment variables:
   - Set `AUTH_SERVER_URL` to the OAuth service URL
   - Set `ALLOWED_ORIGINS` to include both service URLs

2. **Update MCP Service** environment variables:
   - Set `AUTH_SERVER_URL` to the OAuth service URL
   - Set `MCP_SERVER_URL` to the MCP service URL + `/mcp`
   - Set `ALLOWED_ORIGINS` to include both service URLs

### Step 5: Configure Auth0

Update your Auth0 application settings with the new Railway URLs:

#### Allowed Callback URLs
```
https://oauth-auth-server-production-abc123.up.railway.app/oauth/callback
```

#### Allowed Web Origins
```
https://oauth-auth-server-production-abc123.up.railway.app
https://mcp-resource-server-production-xyz789.up.railway.app
```

#### Allowed Origins (CORS)
```
https://oauth-auth-server-production-abc123.up.railway.app
https://mcp-resource-server-production-xyz789.up.railway.app
```

## Helper Commands

### Generate Environment Variables
```bash
npm run railway:env
```
Choose option 1 for multi-service deployment.

### Test Deployment
```bash
# Health checks
curl https://oauth-auth-server-production-abc123.up.railway.app/health
curl https://mcp-resource-server-production-xyz789.up.railway.app/health

# OAuth metadata
curl https://oauth-auth-server-production-abc123.up.railway.app/.well-known/oauth-authorization-server

# MCP metadata
curl https://mcp-resource-server-production-xyz789.up.railway.app/.well-known/oauth-protected-resource

# MCP Inspector test
mcp-inspector https://mcp-resource-server-production-xyz789.up.railway.app/mcp
```

## Deployment Verification

### 1. Service Health
Both services should respond with status 200:
- OAuth Health: `https://oauth-service-url/health`
- MCP Health: `https://mcp-service-url/health`

### 2. OAuth Discovery
OAuth metadata should include all required endpoints:
```json
{
  "issuer": "https://oauth-service-url/",
  "authorization_endpoint": "https://oauth-service-url/authorize",
  "token_endpoint": "https://oauth-service-url/token",
  "registration_endpoint": "https://oauth-service-url/register",
  "introspection_endpoint": "https://oauth-service-url/introspect"
}
```

### 3. MCP Resource Discovery
MCP metadata should reference the OAuth server:
```json
{
  "resource": "https://mcp-service-url/mcp",
  "authorization_servers": ["https://oauth-service-url/"]
}
```

### 4. Inter-Service Communication
MCP server should successfully communicate with OAuth server for token validation.

## Benefits of Multi-Service Deployment

### ✅ Advantages
- **Independent Scaling**: Scale OAuth and MCP services separately
- **Fault Isolation**: Issues in one service don't affect the other
- **Clear Separation**: Clean architectural boundaries
- **Easier Debugging**: Isolated logs and metrics per service
- **Flexible Configuration**: Different environment variables per service

### ⚠️ Considerations
- **Network Latency**: Inter-service communication over HTTP
- **Management Overhead**: Two services to monitor and maintain
- **Cost**: Potentially higher Railway costs for multiple services

## Troubleshooting

### Common Issues

1. **Service Communication Failures**
   - Check `AUTH_SERVER_URL` in MCP service
   - Verify both services are running
   - Check network connectivity between services

2. **Environment Variable Issues**
   - Ensure all required variables are set
   - Check Railway environment variable dashboard
   - Verify URLs are correct and accessible

3. **Auth0 Configuration**
   - Update callback URLs with OAuth service URL
   - Check CORS settings include both service URLs
   - Verify client secret is set correctly

4. **Port Conflicts**
   - Railway assigns ports automatically
   - Don't hardcode ports in production
   - Use `process.env.PORT` in your code

### Debug Commands
```bash
# Check service logs in Railway dashboard
railway logs --service oauth-auth-server
railway logs --service mcp-resource-server

# Test service endpoints
curl -v https://oauth-service-url/health
curl -v https://mcp-service-url/health

# Check environment variables
railway vars --service oauth-auth-server
railway vars --service mcp-resource-server
```

## Monitoring and Maintenance

### Health Monitoring
- Set up Railway's built-in health checks
- Monitor both services for uptime and response times
- Check Railway metrics dashboard regularly

### Log Management
- Use Railway's logging interface
- Monitor for OAuth authentication errors
- Track MCP request patterns and errors

### Updates and Deployments
- Deploy services independently
- Test OAuth flow after each deployment
- Monitor inter-service communication after updates

---

**Next Steps**: After successful deployment, test the complete OAuth flow with MCP Inspector and update your client applications to use the new Railway URLs.