# Railway Deployment Options

Your MCP OAuth server can be deployed to Railway in multiple ways. This guide explains each option and when to use them.

## 🏗️ Deployment Options Overview

### Option 1: Multi-Service Deployment (Recommended)
- **Two separate Railway services**
- OAuth server + MCP server as independent services
- Best for production and scalability

### Option 2: Single Service Deployment
- **One Railway service** running both servers
- Simpler setup but less flexible
- Good for development and testing

## 📊 Comparison Matrix

| Feature | Multi-Service | Single Service |
|---------|---------------|----------------|
| **Complexity** | Medium | Low |
| **Scalability** | High | Medium |
| **Fault Isolation** | High | Low |
| **Resource Usage** | Higher | Lower |
| **Cost** | Higher | Lower |
| **Debugging** | Easier | Harder |
| **Maintenance** | More complex | Simpler |

## 🚀 Option 1: Multi-Service Deployment

### When to Use
- ✅ **Production environments**
- ✅ **High availability requirements**
- ✅ **Independent scaling needs**
- ✅ **Clear service boundaries**
- ✅ **Team collaboration**

### Architecture
```
┌─────────────────────┐    ┌─────────────────────┐
│   OAuth Service     │    │    MCP Service      │
│ (Railway Service 1) │◄───┤ (Railway Service 2) │
│                     │    │                     │
│ ▪ Authentication    │    │ ▪ MCP tools         │
│ ▪ Token management  │    │ ▪ Resource serving  │
│ ▪ Client registration│    │ ▪ OAuth protection  │
└─────────────────────┘    └─────────────────────┘
```

### Quick Setup
1. **Generate environment variables**:
   ```bash
   npm run railway:env
   # Choose option 1 for multi-service
   ```

2. **Deploy OAuth service**:
   - Start command: `npm run start:auth-server`
   - Use environment variables from `.env.oauth-service`

3. **Deploy MCP service**:
   - Start command: `npm run start:mcp-server`
   - Use environment variables from `.env.mcp-service`

4. **Update Auth0** with both service URLs

### Benefits
- **Independent scaling**: Scale OAuth and MCP services separately
- **Fault isolation**: Issues in one service don't affect the other
- **Clear boundaries**: Clean separation of authentication and resource serving
- **Easier debugging**: Isolated logs and metrics per service
- **Flexible configuration**: Different settings per service

### Drawbacks
- **Network latency**: Inter-service communication over HTTP
- **Management overhead**: Two services to monitor
- **Higher cost**: More Railway resources

## 🔧 Option 2: Single Service Deployment

### When to Use
- ✅ **Development and testing**
- ✅ **Lower traffic applications**
- ✅ **Cost-sensitive deployments**
- ✅ **Simple use cases**
- ✅ **Prototype/MVP applications**

### Architecture
```
┌─────────────────────────────────────┐
│         Railway Service             │
│                                     │
│  ┌─────────────┐ ┌─────────────┐   │
│  │OAuth Server │ │ MCP Server  │   │
│  │(Port 3001)  │ │(Port 3000)  │   │
│  └─────────────┘ └─────────────┘   │
│                                     │
│ ▪ Both servers in one service       │
│ ▪ Shared resources and logs         │
│ ▪ Single deployment and config      │
└─────────────────────────────────────┘
```

### Quick Setup
1. **Generate environment variables**:
   ```bash
   npm run railway:env
   # Choose option 2 for single service
   ```

2. **Deploy single service**:
   - Start command: `npm run start:mcp-server`
   - Use environment variables from `.env.prod`

3. **Update Auth0** with service URL

### Benefits
- **Simpler deployment**: One service to manage
- **Lower cost**: Single Railway service
- **Easier configuration**: One set of environment variables
- **Faster development**: Less complex setup

### Drawbacks
- **Limited scalability**: Both servers share resources
- **Fault coupling**: Issues affect both functions
- **Harder debugging**: Mixed logs and metrics

## 🛠️ Technical Implementation

### File Structure
```
├── railway.toml                    # Default (MCP server)
├── railway-oauth.toml              # OAuth server config
├── railway-mcp.toml                # MCP server config
├── .env.oauth-service              # OAuth service env vars
├── .env.mcp-service                # MCP service env vars
├── .env.prod                       # Single service env vars
└── scripts/
    ├── railway-deploy.sh           # Deployment script
    └── setup-railway-env.js        # Environment generator
```

### Environment Variables

Both options use the same core variables but with different configurations:

#### Common Variables
```bash
NODE_ENV=production
HOST=0.0.0.0
AUTH0_DOMAIN=dev-hucvrh1e7wf8sga1.us.auth0.com
AUTH0_CLIENT_ID=8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf
AUTH0_CLIENT_SECRET=your-secret-here
AUTH0_AUDIENCE=https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/
OAUTH_DEV_MODE=false
```

#### Multi-Service Specific
```bash
# OAuth Service
AUTH_SERVER_URL=https://oauth-service-url
SERVER_TYPE=oauth

# MCP Service
AUTH_SERVER_URL=https://oauth-service-url
MCP_SERVER_URL=https://mcp-service-url/mcp
ENABLE_OAUTH=true
SERVER_TYPE=mcp
```

#### Single Service Specific
```bash
AUTH_SERVER_URL=https://single-service-url
MCP_SERVER_URL=https://single-service-url/mcp
ENABLE_OAUTH=true
SERVER_TYPE=single
```

## 🧪 Testing Your Deployment

### Health Checks
```bash
# Multi-service
curl https://oauth-service-url/health
curl https://mcp-service-url/health

# Single service
curl https://single-service-url/health
```

### OAuth Discovery
```bash
# Multi-service
curl https://oauth-service-url/.well-known/oauth-authorization-server

# Single service
curl https://single-service-url/.well-known/oauth-authorization-server
```

### MCP Integration
```bash
# Multi-service
mcp-inspector https://mcp-service-url/mcp

# Single service
mcp-inspector https://single-service-url/mcp
```

## 📚 Documentation Links

- **Multi-Service Guide**: [RAILWAY_MULTI_SERVICE_DEPLOYMENT.md](RAILWAY_MULTI_SERVICE_DEPLOYMENT.md)
- **Single Service Guide**: [RAILWAY_DEPLOYMENT.md](RAILWAY_DEPLOYMENT.md)
- **Auth0 Configuration**: [AUTH0_RAILWAY_CONFIG.md](AUTH0_RAILWAY_CONFIG.md)
- **OAuth Development Mode**: [OAUTH_DEVELOPMENT_MODE.md](OAUTH_DEVELOPMENT_MODE.md)

## 🎯 Recommendations

### For Production
- ✅ **Use Multi-Service Deployment**
- ✅ **Set up monitoring for both services**
- ✅ **Configure proper Auth0 production settings**
- ✅ **Enable logging and metrics**
- ✅ **Set up health checks**

### For Development
- ✅ **Use Single Service Deployment**
- ✅ **Enable OAuth development mode if needed**
- ✅ **Test with MCP Inspector**
- ✅ **Use local Auth0 development tenant**

### Migration Path
1. **Start with Single Service** for development
2. **Test OAuth flow** thoroughly
3. **Migrate to Multi-Service** for production
4. **Update client configurations**
5. **Monitor and optimize**

## 🔍 Troubleshooting

### Common Issues
1. **Service Communication**: Check inter-service URLs
2. **Environment Variables**: Verify all required variables are set
3. **Auth0 Configuration**: Update callback URLs for your deployment type
4. **Port Conflicts**: Use Railway's assigned ports
5. **CORS Issues**: Include all service URLs in CORS settings

### Debug Commands
```bash
# Check Railway deployment
railway status
railway logs

# Test endpoints
curl -v https://your-service-url/health
curl -v https://your-service-url/.well-known/oauth-authorization-server

# Generate new environment variables
npm run railway:env
```

---

**Choose your deployment option based on your needs and follow the corresponding detailed guide for implementation.**