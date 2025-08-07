# Railway Deployment Guide - Stytch Integration

## 🏗️ Architecture Overview

This setup deploys a single MCP service with Stytch authentication:

```
┌─────────────────────┐    ┌─────────────────────┐
│   Stytch Service    │    │    MCP Service      │
│   (External SaaS)   │◄───┤ (Railway Service)   │
│                     │    │                     │
│ • JWT token issuing │    │ • MCP tools         │
│ • JWKS public keys  │    │ • JWKS validation   │
│ • OAuth flows       │    │ • Resource serving  │
│ • User management   │    │ • /health endpoint  │
└─────────────────────┘    └─────────────────────┘
```

## 🚀 Step-by-Step Deployment

### Phase 1: Configure Stytch

1. **Set up Stytch Project**
   - Go to [Stytch Dashboard](https://stytch.com/dashboard)
   - Create a new project or use existing one
   - Note your Project ID and Secret

2. **Configure OAuth in Stytch**
   - Go to OAuth settings in Stytch dashboard
   - Add your callback URLs
   - Enable required OAuth providers (Google, GitHub, etc.)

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
   ```
   NODE_ENV=production
   HOST=0.0.0.0
   DISABLE_LOGGING_COLORS=true
   ENABLE_OAUTH=true
   
   # Stytch Configuration
   STYTCH_PROJECT_ID=project-test-your-project-id
   STYTCH_SECRET=secret-test-your-secret-key
   STYTCH_DOMAIN=https://your-project.customers.stytch.dev
   
   # Server Configuration
   MCP_BASE_SERVER_URL=https://your-mcp-service.up.railway.app
   
   # JWKS Configuration
   JWKS_URI=https://your-project.customers.stytch.dev/.well-known/jwks.json
   JWT_ISSUER=https://your-project.customers.stytch.dev
   JWT_AUDIENCE=project-test-your-project-id
   
   CONFIG_PATH=./books/structure.yaml
   ```

4. **Get MCP Service URL**
   - Deploy the MCP service
   - Note the Railway URL (e.g., `https://your-mcp-service.up.railway.app`)

### Phase 3: Update Stytch Configuration

1. **Update Stytch Redirect URLs**
   - Go to Stytch Dashboard → OAuth settings
   - Add your MCP service callback URL:
     ```
     https://your-mcp-service.up.railway.app/auth/callback
     ```

2. **Configure CORS Origins**
   - In Stytch dashboard, add your MCP service URL to allowed origins
   - Include any client applications that will use the MCP server

## 🧪 Testing Your Deployment

### Test MCP Service

1. **Health Check**
   ```bash
   curl https://your-mcp-service.up.railway.app/health
   ```

2. **OAuth Protected Resource Metadata**
   ```bash
   curl https://your-mcp-service.up.railway.app/.well-known/oauth-protected-resource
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
       "title": "Your Book Title",
       "author": "Your Author"
     }
   }
   ```

### Test Stytch Integration

1. **JWKS Endpoint**
   ```bash
   curl https://your-project.customers.stytch.dev/.well-known/jwks.json
   ```

2. **Test Authentication Flow**
   ```bash
   # Use Claude Code or MCP Inspector to test OAuth flow
   mcp-inspector https://your-mcp-service.up.railway.app/mcp
   ```

## 🔧 Troubleshooting

### Common Issues

1. **MCP Service Health Check Failing**
   - Verify Stytch environment variables are correct
   - Check if JWKS endpoint is accessible
   - Verify MCP_BASE_SERVER_URL points to your service

2. **JWT Validation Errors**
   - Check JWKS_URI matches your Stytch project
   - Verify JWT_ISSUER and JWT_AUDIENCE are correct
   - Ensure Stytch project is properly configured

3. **CORS Errors**
   - Check Stytch dashboard CORS configuration
   - Verify redirect URLs are correctly set
   - Ensure no trailing slashes in URLs

### Debug Commands

```bash
# Check MCP service logs
railway logs --service=your-mcp-service

# Test JWKS endpoint
curl -v https://your-project.customers.stytch.dev/.well-known/jwks.json

# Test MCP health
curl -v https://your-mcp-service.up.railway.app/health
```

## 📋 Deployment Checklist

- [ ] Stytch project configured with OAuth
- [ ] MCP service deployed and healthy
- [ ] Stytch environment variables set in Railway
- [ ] Stytch redirect URLs updated
- [ ] CORS configuration updated in Stytch
- [ ] MCP service returns 200 on health checks
- [ ] JWKS endpoint accessible
- [ ] MCP protected resource metadata working
- [ ] End-to-end authentication flow tested

## 🎯 Benefits of Stytch Integration

✅ **Managed Authentication**: No need to maintain auth server  
✅ **JWT/JWKS Standards**: Industry standard token validation  
✅ **Multiple Auth Methods**: Email magic links, OAuth, passwords  
✅ **Simplified Architecture**: Single service deployment  
✅ **Enterprise Ready**: Built-in security and compliance  
✅ **Developer Friendly**: Great docs and dashboard  

---

**This single-service architecture with Stytch provides a robust, scalable foundation for your MCP OAuth deployment on Railway.**