import dotenv from 'dotenv';
import axios from 'axios';
import crypto from 'crypto';
import { createLogger } from './src/utils/logger';

// Load environment variables
dotenv.config({ path: '.env.local' });

const logger = createLogger('OAuth Test');
const BASE_URL = process.env['SERVER_BASE_URL'] || 'http://localhost:3000';

/**
 * Generate PKCE challenge
 */
function generatePKCE() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

/**
 * Test OAuth Discovery Endpoints
 */
async function testDiscovery() {
  logger.info('Testing OAuth Discovery Endpoints...');
  
  try {
    // Test Authorization Server Metadata
    const authServerResponse = await axios.get(`${BASE_URL}/.well-known/oauth-authorization-server`);
    logger.info('Authorization Server Metadata:', authServerResponse.data);
    
    // Test Protected Resource Metadata
    const resourceResponse = await axios.get(`${BASE_URL}/.well-known/oauth-protected-resource`);
    logger.info('Protected Resource Metadata:', resourceResponse.data);
    
    return true;
  } catch (error) {
    logger.error('Discovery test failed:', error);
    return false;
  }
}

/**
 * Test Dynamic Client Registration
 */
async function testClientRegistration() {
  logger.info('Testing Dynamic Client Registration...');
  
  try {
    const registrationData = {
      redirect_uris: ['http://localhost:3000/callback'],
      client_name: 'Test MCP Client',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: 'openid profile email mcp:access'
    };
    
    const response = await axios.post(`${BASE_URL}/oauth/register`, registrationData);
    logger.info('Client Registration Response:', response.data);
    
    return response.data;
  } catch (error) {
    logger.error('Client registration failed:', error);
    return null;
  }
}

/**
 * Test OAuth Authorization Flow
 */
async function testAuthorizationFlow(clientId: string) {
  logger.info('Testing Authorization Flow...');
  
  const { verifier, challenge } = generatePKCE();
  const state = crypto.randomBytes(16).toString('base64url');
  
  const authUrl = new URL(`${BASE_URL}/oauth/authorize`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', 'http://localhost:3000/callback');
  authUrl.searchParams.set('scope', 'openid profile email mcp:access');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('resource', BASE_URL);
  
  logger.info('Authorization URL:', authUrl.toString());
  logger.info('PKCE Verifier:', verifier);
  logger.info('State:', state);
  
  return {
    authUrl: authUrl.toString(),
    verifier,
    state
  };
}

/**
 * Test Health Check
 */
async function testHealthCheck() {
  logger.info('Testing Health Check...');
  
  try {
    const response = await axios.get(`${BASE_URL}/health`);
    logger.info('Health Check Response:', response.data);
    return true;
  } catch (error) {
    logger.error('Health check failed:', error);
    return false;
  }
}

/**
 * Test SSE Connection (without auth)
 */
async function testSSEConnection() {
  logger.info('Testing SSE Connection (should fail without auth)...');
  
  try {
    await axios.get(`${BASE_URL}/sse`, {
      headers: {
        'Accept': 'text/event-stream'
      }
    });
    logger.error('SSE connection should have failed without auth!');
    return false;
  } catch (error: any) {
    if (error.response?.status === 401) {
      logger.info('SSE correctly rejected unauthenticated request');
      logger.info('WWW-Authenticate header:', error.response.headers['www-authenticate']);
      return true;
    }
    logger.error('Unexpected error:', error);
    return false;
  }
}

/**
 * Main test runner
 */
async function runTests() {
  logger.info('=== Starting OAuth Local Tests ===');
  logger.info(`Testing server at: ${BASE_URL}`);
  logger.info('');
  
  // Test 1: Health Check
  logger.info('--- Test 1: Health Check ---');
  const healthOk = await testHealthCheck();
  logger.info(`Health Check: ${healthOk ? '✅ PASSED' : '❌ FAILED'}`);
  logger.info('');
  
  // Test 2: Discovery Endpoints
  logger.info('--- Test 2: Discovery Endpoints ---');
  const discoveryOk = await testDiscovery();
  logger.info(`Discovery: ${discoveryOk ? '✅ PASSED' : '❌ FAILED'}`);
  logger.info('');
  
  // Test 3: Client Registration
  logger.info('--- Test 3: Client Registration ---');
  const client = await testClientRegistration();
  logger.info(`Client Registration: ${client ? '✅ PASSED' : '❌ FAILED'}`);
  logger.info('');
  
  // Test 4: Authorization Flow
  if (client) {
    logger.info('--- Test 4: Authorization Flow ---');
    const authFlow = await testAuthorizationFlow(client.client_id);
    logger.info('To complete the auth flow:');
    logger.info('1. Open this URL in your browser:', authFlow.authUrl);
    logger.info('2. You will be redirected to Auth0');
    logger.info('3. After login, you will get a callback with a code');
    logger.info('4. Use the code with the verifier to exchange for tokens');
    logger.info('');
  }
  
  // Test 5: SSE Authentication
  logger.info('--- Test 5: SSE Authentication ---');
  const sseAuthOk = await testSSEConnection();
  logger.info(`SSE Authentication: ${sseAuthOk ? '✅ PASSED' : '❌ FAILED'}`);
  logger.info('');
  
  logger.info('=== Test Summary ===');
  logger.info(`Health Check: ${healthOk ? '✅' : '❌'}`);
  logger.info(`Discovery: ${discoveryOk ? '✅' : '❌'}`);
  logger.info(`Client Registration: ${client ? '✅' : '❌'}`);
  logger.info(`SSE Authentication: ${sseAuthOk ? '✅' : '❌'}`);
}

// Run tests if this is the main module
if (require.main === module) {
  runTests().catch(error => {
    logger.error('Test runner failed:', error);
    process.exit(1);
  });
}