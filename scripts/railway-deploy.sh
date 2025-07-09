#!/bin/bash

# Railway Deployment Script
# This script helps deploy both services to Railway

set -e

echo "🚀 Starting Railway deployment for MCP OAuth Server"
echo

# Check if Railway CLI is installed
if ! command -v railway &> /dev/null; then
    echo "❌ Railway CLI not found. Please install it first:"
    echo "npm install -g @railway/cli"
    exit 1
fi

# Check if user is logged in
if ! railway whoami &> /dev/null; then
    echo "❌ Not logged in to Railway. Please run:"
    echo "railway login"
    exit 1
fi

echo "✅ Railway CLI ready"
echo

# Build the project
echo "📦 Building project..."
npm run build
echo "✅ Build completed"
echo

# Deploy OAuth Authorization Server
echo "🔐 Deploying OAuth Authorization Server..."
echo "This will be the OAuth server that handles authentication"
echo

read -p "Enter a name for your OAuth server service (e.g., my-oauth-server): " OAUTH_SERVICE_NAME
if [[ -z "$OAUTH_SERVICE_NAME" ]]; then
    OAUTH_SERVICE_NAME="oauth-auth-server"
fi

echo "Creating Railway project and deploying OAuth server..."
railway deploy --service $OAUTH_SERVICE_NAME

echo "✅ OAuth server deployed!"
echo

# Get OAuth server URL
echo "📋 Please copy the Railway URL for your OAuth server"
echo "It should look like: https://$OAUTH_SERVICE_NAME-production-xxxx.up.railway.app"
read -p "Enter the OAuth server URL: " OAUTH_SERVER_URL

if [[ -z "$OAUTH_SERVER_URL" ]]; then
    echo "❌ OAuth server URL is required to continue"
    exit 1
fi

echo

# Deploy MCP Resource Server
echo "📚 Deploying MCP Resource Server..."
echo "This will be the MCP server that serves your tools and resources"
echo

read -p "Enter a name for your MCP server service (e.g., my-mcp-server): " MCP_SERVICE_NAME
if [[ -z "$MCP_SERVICE_NAME" ]]; then
    MCP_SERVICE_NAME="mcp-resource-server"
fi

echo "Deploying MCP resource server..."
railway deploy --service $MCP_SERVICE_NAME

echo "✅ MCP server deployed!"
echo

# Get MCP server URL
echo "📋 Please copy the Railway URL for your MCP server"
echo "It should look like: https://$MCP_SERVICE_NAME-production-xxxx.up.railway.app"
read -p "Enter the MCP server URL: " MCP_SERVER_URL

if [[ -z "$MCP_SERVER_URL" ]]; then
    echo "❌ MCP server URL is required to complete setup"
    exit 1
fi

echo
echo "🎉 Deployment completed!"
echo
echo "📋 Next steps:"
echo "1. Update environment variables in Railway dashboard:"
echo "   - OAuth Server: Set AUTH_SERVER_URL=$OAUTH_SERVER_URL"
echo "   - MCP Server: Set AUTH_SERVER_URL=$OAUTH_SERVER_URL"
echo "   - MCP Server: Set MCP_SERVER_URL=$MCP_SERVER_URL/mcp"
echo
echo "2. Update Auth0 configuration:"
echo "   - Add callback URL: $OAUTH_SERVER_URL/oauth/callback"
echo "   - Add allowed origins: $OAUTH_SERVER_URL, $MCP_SERVER_URL"
echo
echo "3. Test your deployment:"
echo "   - OAuth metadata: $OAUTH_SERVER_URL/.well-known/oauth-authorization-server"
echo "   - MCP metadata: $MCP_SERVER_URL/.well-known/oauth-protected-resource"
echo "   - Health checks: $OAUTH_SERVER_URL/health and $MCP_SERVER_URL/health"
echo
echo "4. Use MCP Inspector to test:"
echo "   mcp-inspector $MCP_SERVER_URL/mcp"
echo
echo "🔗 Your deployed services:"
echo "   OAuth Server: $OAUTH_SERVER_URL"
echo "   MCP Server: $MCP_SERVER_URL"