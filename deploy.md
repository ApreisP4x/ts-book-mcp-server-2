# Deployment Guide

## 🐳 Local Docker Development

```bash
# Install new dependencies
npm install

# Build and run with Docker Compose
docker-compose up --build

# Run in background
docker-compose up -d --build

# View logs
docker-compose logs -f book-mcp-server

# Stop services
docker-compose down
```

## 🌐 Remote Deployment

### Option 1: Docker Hub

```bash
# Build and tag image
docker build -t your-username/ts-book-mcp-server:latest .

# Push to Docker Hub
docker push your-username/ts-book-mcp-server:latest

# On remote server, pull and run
docker pull your-username/ts-book-mcp-server:latest
docker run -d \
  --name book-mcp-server \
  -p 3000:3000 \
  -v $(pwd)/books:/app/books \
  -v $(pwd)/backups:/app/backups \
  -e NODE_ENV=production \
  your-username/ts-book-mcp-server:latest
```

### Option 2: Direct Deployment

```bash
# Copy files to remote server
scp -r . user@your-server:/path/to/deployment/

# SSH to server and deploy
ssh user@your-server
cd /path/to/deployment/
docker-compose up -d --build
```

### Option 3: Cloud Platforms

#### Railway
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and deploy
railway login
railway link
railway up
```

#### DigitalOcean App Platform
- Connect your GitHub repository
- Set build command: `npm run build`
- Set run command: `npm run start:http`
- Set port: `3000`

#### AWS ECS / Google Cloud Run
- Build image: `docker build -t book-mcp-server .`
- Push to registry and deploy following platform docs

## 🔧 Configuration for Claude Code

Once deployed, configure Claude Code to use the HTTP endpoint:

```json
{
  "mcpServers": {
    "remote-book-server": {
      "command": "curl",
      "args": [
        "-X", "POST",
        "-H", "Content-Type: application/json",
        "-d", "@-",
        "https://your-domain.com/mcp"
      ]
    }
  }
}
```

Or use the MCP HTTP client pattern:

```json
{
  "mcpServers": {
    "remote-book-server": {
      "type": "http",
      "url": "https://your-domain.com/mcp"
    }
  }
}
```

## 📊 Monitoring

### Health Checks
- Health endpoint: `https://your-domain.com/health`
- Info endpoint: `https://your-domain.com/info`

### Logs
```bash
# Docker Compose logs
docker-compose logs -f book-mcp-server

# Docker container logs
docker logs -f book-mcp-server
```

### Metrics
The server provides structured JSON responses for monitoring:
- Request/response times
- Tool usage statistics  
- Configuration status
- Book information

## 🔐 Security Considerations

1. **Environment Variables**
   ```bash
   # Create .env file
   NODE_ENV=production
   PORT=3000
   HOST=0.0.0.0
   CONFIG_PATH=/app/books/structure.yaml
   ```

2. **Nginx Rate Limiting**
   - API rate limiting configured in nginx.conf
   - Adjust `rate=10r/s` as needed

3. **CORS Configuration**
   - Update CORS origins in http-server.ts for production
   - Currently allows all origins for development

4. **SSL/TLS**
   - Use SSL certificates for production
   - Let's Encrypt recommended for free certificates

## 🧪 Testing

```bash
# Test health endpoint
curl https://your-domain.com/health

# Test MCP endpoint (requires proper MCP client)
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' \
  https://your-domain.com/mcp
```