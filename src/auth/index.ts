import express from 'express';
import cors from 'cors';
import { OAuthServerConfig, Auth0Config } from '../types/auth';
import { createLogger } from '../utils/logger';
import { 
  createAuthorizationServerMetadata, 
  createProtectedResourceMetadata,
  createOAuthHealthCheck,
  createOAuthCorsConfig,
  wwwAuthenticateMiddleware
} from './discovery';
import { 
  createJWKSClient,
  createJWTAuthMiddleware,
  createResourceAuthMiddleware,
  createOptionalAuthMiddleware,
  requireScopes,
  requireAudience
} from './middleware';
import {
  createAuthorizationEndpoint,
  createTokenEndpoint,
  createRefreshTokenEndpoint,
  createCallbackEndpoint,
  createRevocationEndpoint
} from './oauth';
import {
  createRegistrationEndpoint,
  createClientConfigEndpoint,
  createClientUpdateEndpoint,
  createClientDeleteEndpoint
} from './registration';

const logger = createLogger('OAuth Server');

/**
 * Create OAuth server configuration from environment
 */
export function createOAuthConfig(): OAuthServerConfig {
  const auth0Domain = process.env['AUTH0_DOMAIN'];
  const auth0ClientId = process.env['AUTH0_CLIENT_ID'];
  const auth0ClientSecret = process.env['AUTH0_CLIENT_SECRET'];
  const auth0Audience = process.env['AUTH0_AUDIENCE'];
  const baseUrl = process.env['SERVER_BASE_URL'] || 'http://localhost:3000';
  const issuer = process.env['OAUTH_ISSUER_URL'] || baseUrl;

  if (!auth0Domain || !auth0ClientId || !auth0Audience) {
    throw new Error('Missing required Auth0 configuration. Please set AUTH0_DOMAIN, AUTH0_CLIENT_ID, and AUTH0_AUDIENCE environment variables.');
  }

  const auth0Config: Auth0Config = {
    domain: auth0Domain,
    clientId: auth0ClientId,
    clientSecret: auth0ClientSecret,
    audience: auth0Audience,
    issuer: `https://${auth0Domain}/`,
    jwksUri: `https://${auth0Domain}/.well-known/jwks.json`,
    algorithms: ['RS256'],
  };

  const config: OAuthServerConfig = {
    issuer,
    baseUrl,
    auth0: auth0Config,
    tokenLifetime: parseInt(process.env['TOKEN_LIFETIME'] || '3600'), // 1 hour
    refreshTokenLifetime: parseInt(process.env['REFRESH_TOKEN_LIFETIME'] || '2592000'), // 30 days
    requireClientAuthentication: process.env['REQUIRE_CLIENT_AUTH'] === 'true',
    supportedScopes: (process.env['SUPPORTED_SCOPES'] || 'openid,profile,email,mcp:access').split(','),
    allowedOrigins: (process.env['ALLOWED_ORIGINS'] || '*').split(','),
  };

  return config;
}

/**
 * Create OAuth-enabled Express router
 */
export function createOAuthRouter(config: OAuthServerConfig) {
  const router = express.Router();
  
  // CORS configuration
  const corsOptions = createOAuthCorsConfig(config);
  router.use(cors(corsOptions));

  // Add WWW-Authenticate header middleware
  router.use(wwwAuthenticateMiddleware(config, 'MCP Server'));

  // Parse JSON bodies
  router.use(express.json());
  router.use(express.urlencoded({ extended: true }));

  // OAuth Discovery Endpoints
  router.get('/.well-known/oauth-authorization-server', createAuthorizationServerMetadata(config));
  router.get('/.well-known/oauth-protected-resource', createProtectedResourceMetadata(config));

  // OAuth Flow Endpoints
  router.get('/oauth/authorize', createAuthorizationEndpoint(config));
  router.post('/oauth/token', createTokenEndpoint(config));
  router.post('/oauth/refresh', createRefreshTokenEndpoint(config));
  router.get('/oauth/callback', createCallbackEndpoint(config));
  router.post('/oauth/revoke', createRevocationEndpoint(config));

  // Dynamic Client Registration Endpoints
  router.post('/oauth/register', createRegistrationEndpoint(config));
  router.get('/oauth/clients/:client_id', createClientConfigEndpoint(config));
  router.put('/oauth/clients/:client_id', createClientUpdateEndpoint(config));
  router.delete('/oauth/clients/:client_id', createClientDeleteEndpoint(config));

  // Health Check
  router.get('/oauth/health', createOAuthHealthCheck(config));

  logger.info('OAuth router configured with endpoints:', {
    issuer: config.issuer,
    baseUrl: config.baseUrl,
    supportedScopes: config.supportedScopes,
    allowedOrigins: config.allowedOrigins,
  });

  return router;
}

/**
 * Create authentication middleware for MCP endpoints
 */
export function createMCPAuthMiddleware(config: OAuthServerConfig) {
  const jwksClient = createJWKSClient(config.auth0);
  
  return {
    // Required authentication with MCP scope
    required: createResourceAuthMiddleware(
      config.auth0,
      jwksClient,
      config.baseUrl,
      ['mcp:access']
    ),
    
    // Optional authentication
    optional: createOptionalAuthMiddleware(config.auth0, jwksClient),
    
    // Scope validation
    requireScopes,
    
    // Audience validation
    requireAudience,
    
    // Raw JWT middleware
    jwt: createJWTAuthMiddleware(config.auth0, jwksClient),
  };
}

/**
 * Initialize OAuth server
 */
export function initializeOAuthServer(app: express.Application) {
  try {
    const config = createOAuthConfig();
    const oauthRouter = createOAuthRouter(config);
    
    // Mount OAuth router
    app.use(oauthRouter);
    
    // Create auth middleware
    const authMiddleware = createMCPAuthMiddleware(config);
    
    logger.info('OAuth server initialized successfully');
    
    return {
      config,
      authMiddleware,
      jwksClient: createJWKSClient(config.auth0),
    };
  } catch (error) {
    logger.error('Failed to initialize OAuth server:', error);
    throw error;
  }
}

// Export all auth components
export * from './discovery';
export * from './middleware';
export * from './oauth';
export * from './registration';