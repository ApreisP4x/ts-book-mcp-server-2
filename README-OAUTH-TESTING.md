# 🧪 OAuth2.1 Local Testing Guide

This guide will help you test the OAuth2.1 authentication locally before deploying to Railway.

## Prerequisites

1. **Auth0 Account Setup**
   - Create an account at [Auth0.com](https://auth0.com)
   - Create a new **Single Page Application**
   - Note your Auth0 domain, client ID, and client secret

2. **Local Environment**
   - Copy `.env.local` to `.env` and fill in your Auth0 credentials:
     ```bash
     cp .env.local .env
     ```

## 🚀 Quick Start

### Step 1: Install Dependencies
```bash
npm install
npm run build
```

### Step 2: Start the OAuth MCP Server
```bash
# In terminal 1
npm run dev:oauth
```
The server will start at `http://localhost:3000`

### Step 3: Run Automated Tests
```bash
# In terminal 2
npm run test:oauth
```
This will run automated tests for:
- ✅ Health check
- ✅ OAuth discovery endpoints
- ✅ Dynamic client registration
- ✅ Authorization flow setup
- ✅ SSE authentication

### Step 4: Interactive Browser Testing
```bash
# In terminal 3
npm run test:server
```
Open `http://localhost:3001` in your browser for interactive testing.

## 🔍 Testing Flow

### 1. **Basic Health Check**
```bash
curl http://localhost:3000/health
```
Should return server status with OAuth configuration.

### 2. **OAuth Discovery**
```bash
# Authorization server metadata
curl http://localhost:3000/.well-known/oauth-authorization-server

# Protected resource metadata
curl http://localhost:3000/.well-known/oauth-protected-resource
```

### 3. **Dynamic Client Registration**
```bash
curl -X POST http://localhost:3000/oauth/register \
  -H "Content-Type: application/json" \
  -d '{
    "redirect_uris": ["http://localhost:3001/callback"],
    "client_name": "Test Client"
  }'
```
Save the returned `client_id` for the next steps.

### 4. **Test with Browser UI**
1. Open `http://localhost:3001`
2. Click "Test Health Check" and "Test Discovery"
3. Click "Register New Client"
4. Click "Start Authorization Flow"
5. Complete Auth0 login
6. Exchange code for token
7. Test authenticated SSE connection

## 🔐 Auth0 Configuration

### Required Auth0 Settings

1. **Application Settings**:
   - Allowed Callback URLs: `http://localhost:3000/callback, http://localhost:3001/callback`
   - Allowed Web Origins: `http://localhost:3000, http://localhost:3001`
   - Allowed Logout URLs: `http://localhost:3000, http://localhost:3001`

2. **API Settings**:
   - Create an API with identifier: `http://localhost:3000`
   - Enable RBAC
   - Add permissions: `mcp:access`

3. **Advanced Settings**:
   - Grant Types: `authorization_code`, `refresh_token`
   - Enable OIDC Conformant
   - Enable Refresh Token Rotation

## 📊 Test Scenarios

### Scenario 1: Happy Path
1. Register client ✅
2. Start OAuth flow ✅
3. Login with Auth0 ✅
4. Exchange code for token ✅
5. Access protected SSE endpoint ✅

### Scenario 2: Token Refresh
1. Complete happy path
2. Use refresh token to get new access token
3. Verify new token works

### Scenario 3: Error Handling
1. Try accessing SSE without token (should get 401)
2. Try with invalid token (should get 401)
3. Try with expired token (should get 401)

## 🛠️ Troubleshooting

### Common Issues

1. **"Cannot GET /oauth/authorize"**
   - Make sure the OAuth server is running (`npm run dev:oauth`)
   - Check that you're using port 3000, not 3001

2. **Auth0 Callback Error**
   - Verify callback URLs are added to Auth0 application
   - Check that Auth0 domain and client ID are correct in `.env`

3. **Token Validation Fails**
   - Ensure AUTH0_AUDIENCE matches your API identifier
   - Check that JWKS endpoint is accessible

4. **CORS Errors**
   - Add origins to ALLOWED_ORIGINS in `.env`
   - Make sure origins include protocol (http://)

### Debug Mode

Enable debug logging:
```bash
DEBUG=oauth:*,mcp:* npm run dev:oauth
```

## 📝 Test Checklist

Before deploying to production, ensure:

- [ ] All automated tests pass (`npm run test:oauth`)
- [ ] Browser flow completes successfully
- [ ] Token refresh works
- [ ] SSE endpoint requires authentication
- [ ] Error responses include proper OAuth headers
- [ ] Dynamic client registration works
- [ ] PKCE flow is enforced

## 🚢 Next Steps

Once local testing is complete:

1. Update Railway environment variables
2. Deploy to Railway
3. Update Auth0 URLs for production
4. Test with production URLs
5. Connect Claude Desktop

## 📚 Additional Resources

- [OAuth 2.1 Specification](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1-10)
- [MCP Authorization Spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization)
- [Auth0 Documentation](https://auth0.com/docs)
- [PKCE Flow](https://auth0.com/docs/flows/authorization-code-flow-with-proof-key-for-code-exchange-pkce)