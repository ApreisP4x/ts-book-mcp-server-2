# Railway Deployment Guide

This guide explains how to deploy both the OAuth Authorization Server and MCP Resource Server to Railway as separate services.

## Deployment Strategy

We'll deploy **two separate Railway services**:
1. **OAuth Authorization Server** (handles authentication)
2. **MCP Resource Server** (serves MCP tools and resources)

## Pre-Deployment Setup

### 1. Prepare Repository
Ensure your code is committed and pushed to GitHub:
```bash
git add .
git commit -m "Prepare for Railway deployment"
git push origin main
```

### 2. Build the Project
Test that the build works locally:
```bash
npm run build
```

## Railway Deployment Steps

### Service 1: OAuth Authorization Server

1. **Create New Railway Project**
   - Go to [Railway.app](https://railway.app)
   - Click "New Project" → "Deploy from GitHub repo"
   - Select your repository

2. **Configure OAuth Server Service**
   - Service name: `oauth-auth-server`
   - Start command: `npm run start:auth-server`
   - Port: Railway will auto-assign

3. **Set Environment Variables**
   ```bash
   # Required for OAuth server
   AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
   AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
   AUTH0_CLIENT_SECRET=your-auth0-client-secret
   AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
   NODE_ENV=production
   AUTH_SERVER_HOST=0.0.0.0
   OAUTH_DEV_MODE=false
   ```

4. **Deploy and Get URL**
   - Deploy the service
   - Note the assigned Railway URL (e.g., `https://oauth-auth-server-production.up.railway.app`)

### Service 2: MCP Resource Server

1. **Create Second Service**
   - In the same Railway project, add new service
   - Service name: `mcp-resource-server`
   - Start command: `npm run start:mcp-server`

2. **Set Environment Variables**
   ```bash
   # Required for MCP server
   AUTH_SERVER_URL=https://oauth-auth-server-production.up.railway.app
   MCP_SERVER_URL=https://mcp-resource-server-production.up.railway.app/mcp
   NODE_ENV=production
   HOST=0.0.0.0
   ENABLE_OAUTH=true
   OAUTH_DEV_MODE=false
   
   # Auth0 configuration (same as OAuth server)
   AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
   AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
   AUTH0_CLIENT_SECRET=your-auth0-client-secret
   AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
   
   # CORS configuration
   ALLOWED_ORIGINS=https://oauth-auth-server-production.up.railway.app,https://mcp-resource-server-production.up.railway.app
   ```

3. **Deploy and Get URL**
   - Deploy the service
   - Note the assigned Railway URL (e.g., `https://mcp-resource-server-production.up.railway.app`)

## Post-Deployment Configuration

### Update Auth0 Settings

1. **Add Callback URLs**
   - Go to your Auth0 application settings
   - Add to "Allowed Callback URLs":
     ```
     https://oauth-auth-server-production.up.railway.app/oauth/callback
     ```

2. **Add Allowed Origins**
   - Add to "Allowed Web Origins":
     ```
     https://oauth-auth-server-production.up.railway.app
     https://mcp-resource-server-production.up.railway.app
     ```

3. **Update CORS Settings**
   - Add to "Allowed Origins (CORS)":
     ```
     https://oauth-auth-server-production.up.railway.app
     https://mcp-resource-server-production.up.railway.app
     ```

### Update Environment Variables

After getting the Railway URLs, update both services:

1. **OAuth Server**: Update `AUTH_SERVER_URL` to its own Railway URL
2. **MCP Server**: Update both `AUTH_SERVER_URL` and `MCP_SERVER_URL`

## Testing the Deployment

### 1. Health Checks
Test that both services are running:
```bash
# OAuth server
curl https://oauth-auth-server-production.up.railway.app/health

# MCP server  
curl https://mcp-resource-server-production.up.railway.app/health
```

### 2. OAuth Discovery
Test OAuth metadata endpoints:
```bash
# OAuth authorization server metadata
curl https://oauth-auth-server-production.up.railway.app/.well-known/oauth-authorization-server

# MCP protected resource metadata
curl https://mcp-resource-server-production.up.railway.app/.well-known/oauth-protected-resource
```

### 3. MCP Inspector Testing
Use MCP Inspector to test the complete OAuth flow:
```bash
mcp-inspector https://mcp-resource-server-production.up.railway.app/mcp
```

## Alternative: Single Service Deployment

If you prefer to deploy both servers as a single Railway service:

1. **Create process manager script**:
   ```javascript
   // start-both.js
   const { spawn } = require('child_process');
   
   const auth = spawn('node', ['dist/auth-server.js'], { stdio: 'inherit' });
   const mcp = spawn('node', ['dist/mcp-resource-server.js'], { stdio: 'inherit' });
   
   process.on('SIGTERM', () => {
     auth.kill('SIGTERM');
     mcp.kill('SIGTERM');
   });
   ```

2. **Update package.json**:
   ```json
   {
     "scripts": {
       "start:both": "node start-both.js"
     }
   }
   ```

3. **Set start command**: `npm run start:both`

## Troubleshooting

### Common Issues

1. **Build Failures**
   - Ensure all dependencies are in `dependencies` (not `devDependencies`)
   - Check TypeScript compilation errors

2. **Environment Variable Issues**
   - Verify all required variables are set
   - Check sensitive variables are properly secured

3. **CORS Errors**
   - Update `ALLOWED_ORIGINS` with correct Railway URLs
   - Ensure Auth0 has correct callback URLs

4. **Service Communication**
   - Verify `AUTH_SERVER_URL` points to OAuth server Railway URL
   - Check that both services can communicate

### Logs and Debugging

- Use Railway's built-in logging to debug issues
- Check both service logs when debugging OAuth flow
- Monitor health check endpoints

## Security Notes

- Never commit sensitive environment variables
- Use Railway's environment variable management
- Enable HTTPS-only in production
- Regularly rotate Auth0 client secrets
- Monitor both services for unusual activity

---

**Next Steps**: After successful deployment, update your MCP client configurations to use the Railway URLs instead of localhost.