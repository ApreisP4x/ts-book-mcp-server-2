#!/usr/bin/env node

/**
 * Railway Environment Setup Helper
 * Generates environment variable configurations for Railway deployment
 */

const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function ask(question) {
  return new Promise((resolve) => {
    rl.question(question, resolve);
  });
}

async function main() {
  console.log('🔧 Railway Environment Configuration Helper');
  console.log('This will help you generate the correct environment variables for your Railway deployment.\n');

  // Ask for deployment type
  const deploymentType = await ask('Choose deployment type:\n1. Multi-service (separate OAuth + MCP services)\n2. Single service (both servers in one service)\nEnter 1 or 2: ');

  // Get Auth0 details
  console.log('\n📋 You\'ll need your Auth0 configuration details:');
  const auth0Domain = await ask('Auth0 Domain (default: dev-hucvrh1e7wf8sga1.us.auth0.com): ') || 'dev-hucvrh1e7wf8sga1.us.auth0.com';
  const auth0ClientId = await ask('Auth0 Client ID (default: 8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf): ') || '8QIo4HyWyIxcaeEcOsIbLY4PGZPhdFjf';
  const auth0Audience = await ask('Auth0 Audience (default: https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/): ') || 'https://dev-hucvrh1e7wf8sga1.us.auth0.com/api/v2/';

  if (deploymentType === '1') {
    // Multi-service deployment
    const oauthUrl = await ask('\nEnter your OAuth server Railway URL (e.g., https://oauth-server.up.railway.app): ');
    const mcpUrl = await ask('Enter your MCP server Railway URL (e.g., https://mcp-server.up.railway.app): ');
    
    console.log('\n🚀 Generated Environment Variables for Multi-Service Deployment:\n');

    console.log('📋 OAuth Authorization Server Environment Variables:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`NODE_ENV=production`);
    console.log(`HOST=0.0.0.0`);
    console.log(`AUTH_SERVER_URL=${oauthUrl}`);
    console.log(`AUTH0_DOMAIN=${auth0Domain}`);
    console.log(`AUTH0_CLIENT_ID=${auth0ClientId}`);
    console.log(`AUTH0_CLIENT_SECRET=<SET_IN_RAILWAY_DASHBOARD>`);
    console.log(`AUTH0_AUDIENCE=${auth0Audience}`);
    console.log(`OAUTH_DEV_MODE=false`);
    console.log(`ALLOWED_ORIGINS=${oauthUrl},${mcpUrl}`);
    console.log(`SERVER_TYPE=oauth`);

    console.log('\n📚 MCP Resource Server Environment Variables:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`NODE_ENV=production`);
    console.log(`HOST=0.0.0.0`);
    console.log(`ENABLE_OAUTH=true`);
    console.log(`AUTH_SERVER_URL=${oauthUrl}`);
    console.log(`MCP_SERVER_URL=${mcpUrl}/mcp`);
    console.log(`AUTH0_DOMAIN=${auth0Domain}`);
    console.log(`AUTH0_CLIENT_ID=${auth0ClientId}`);
    console.log(`AUTH0_CLIENT_SECRET=<SET_IN_RAILWAY_DASHBOARD>`);
    console.log(`AUTH0_AUDIENCE=${auth0Audience}`);
    console.log(`OAUTH_DEV_MODE=false`);
    console.log(`ALLOWED_ORIGINS=${oauthUrl},${mcpUrl}`);
    console.log(`SERVER_TYPE=mcp`);

    console.log('\n🔗 Auth0 Configuration Updates:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('Add these to your Auth0 application settings:');
    console.log(`\nAllowed Callback URLs:`);
    console.log(`${oauthUrl}/oauth/callback`);
    console.log(`\nAllowed Web Origins:`);
    console.log(`${oauthUrl}`);
    console.log(`${mcpUrl}`);
    console.log(`\nAllowed Origins (CORS):`);
    console.log(`${oauthUrl}`);
    console.log(`${mcpUrl}`);

    console.log('\n✅ Next Steps:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('1. Create OAuth service in Railway with start command: npm run start:auth-server');
    console.log('2. Create MCP service in Railway with start command: npm run start:mcp-server');
    console.log('3. Copy the respective environment variables to each service');
    console.log('4. Set AUTH0_CLIENT_SECRET in both services (keep it secure!)');
    console.log('5. Update Auth0 configuration with the URLs above');
    console.log('6. Test your deployment:');
    console.log(`   - OAuth: ${oauthUrl}/health`);
    console.log(`   - MCP: ${mcpUrl}/health`);
    console.log(`   - OAuth flow: mcp-inspector ${mcpUrl}/mcp`);

  } else {
    // Single service deployment
    const serviceUrl = await ask('\nEnter your Railway service URL (e.g., https://my-service.up.railway.app): ');
    
    console.log('\n🚀 Generated Environment Variables for Single Service Deployment:\n');

    console.log('📋 Single Service Environment Variables:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`NODE_ENV=production`);
    console.log(`HOST=0.0.0.0`);
    console.log(`ENABLE_OAUTH=true`);
    console.log(`AUTH_SERVER_URL=${serviceUrl}`);
    console.log(`MCP_SERVER_URL=${serviceUrl}/mcp`);
    console.log(`AUTH0_DOMAIN=${auth0Domain}`);
    console.log(`AUTH0_CLIENT_ID=${auth0ClientId}`);
    console.log(`AUTH0_CLIENT_SECRET=<SET_IN_RAILWAY_DASHBOARD>`);
    console.log(`AUTH0_AUDIENCE=${auth0Audience}`);
    console.log(`OAUTH_DEV_MODE=false`);
    console.log(`ALLOWED_ORIGINS=${serviceUrl}`);
    console.log(`SERVER_TYPE=single`);

    console.log('\n🔗 Auth0 Configuration Updates:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('Add these to your Auth0 application settings:');
    console.log(`\nAllowed Callback URLs:`);
    console.log(`${serviceUrl}/oauth/callback`);
    console.log(`\nAllowed Web Origins:`);
    console.log(`${serviceUrl}`);
    console.log(`\nAllowed Origins (CORS):`);
    console.log(`${serviceUrl}`);

    console.log('\n✅ Next Steps:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('1. Create Railway service with start command: npm run start:mcp-server');
    console.log('2. Copy the environment variables above to your service');
    console.log('3. Set AUTH0_CLIENT_SECRET in Railway dashboard (keep it secure!)');
    console.log('4. Update Auth0 configuration with the URLs above');
    console.log('5. Test your deployment:');
    console.log(`   - Health: ${serviceUrl}/health`);
    console.log(`   - OAuth flow: mcp-inspector ${serviceUrl}/mcp`);
  }

  rl.close();
}

main().catch(console.error);