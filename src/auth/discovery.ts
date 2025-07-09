import { Request, Response } from 'express';
import { AuthorizationServerMetadata, ProtectedResourceMetadata, OAuthServerConfig } from '../types/auth';
import { createLogger } from '../utils/logger';

const logger = createLogger('OAuth Discovery');

/**
 * OAuth 2.0 Authorization Server Metadata endpoint
 * As per RFC 8414: https://tools.ietf.org/html/rfc8414
 */
export function createAuthorizationServerMetadata(config: OAuthServerConfig) {
  return (_req: Request, res: Response) => {
    try {
      const baseUrl = config.baseUrl;
      const metadata: AuthorizationServerMetadata = {
        issuer: config.issuer,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
        revocation_endpoint: `${baseUrl}/oauth/revoke`,
        userinfo_endpoint: `${config.auth0.issuer}/userinfo`,
        jwks_uri: config.auth0.jwksUri,
        scopes_supported: config.supportedScopes,
        response_types_supported: ['code'],
        response_modes_supported: ['query', 'fragment'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
        code_challenge_methods_supported: ['S256'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
      };

      logger.info('Serving authorization server metadata');
      res.json(metadata);
    } catch (error) {
      logger.error('Error serving authorization server metadata:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  };
}

/**
 * OAuth 2.0 Protected Resource Metadata endpoint
 * As per RFC 9728: https://tools.ietf.org/html/rfc9728
 */
export function createProtectedResourceMetadata(config: OAuthServerConfig) {
  return (_req: Request, res: Response) => {
    try {
      const baseUrl = config.baseUrl;
      const metadata: ProtectedResourceMetadata = {
        resource: baseUrl,
        authorization_servers: [config.issuer],
        scopes_supported: config.supportedScopes,
        bearerTokenMethods_supported: ['header'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
        resource_documentation: `${baseUrl}/docs`,
        protected_resources: [
          `${baseUrl}/sse`,
          `${baseUrl}/api`,
        ],
      };

      logger.info('Serving protected resource metadata');
      res.json(metadata);
    } catch (error) {
      logger.error('Error serving protected resource metadata:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  };
}

/**
 * Create WWW-Authenticate header for 401 responses
 * As per RFC 9728 Section 5.1
 */
export function createWWWAuthenticateHeader(config: OAuthServerConfig, realm?: string): string {
  const baseUrl = config.baseUrl;
  const realmPart = realm ? `realm="${realm}", ` : '';
  return `Bearer ${realmPart}as_uri="${config.issuer}", rs_uri="${baseUrl}/.well-known/oauth-protected-resource"`;
}

/**
 * Middleware to add WWW-Authenticate header to 401 responses
 */
export function wwwAuthenticateMiddleware(config: OAuthServerConfig, realm?: string) {
  return (_req: Request, res: Response, next: Function) => {
    const originalSend = res.send;
    
    res.send = function(data) {
      if (res.statusCode === 401) {
        res.setHeader('WWW-Authenticate', createWWWAuthenticateHeader(config, realm));
      }
      return originalSend.call(this, data);
    };

    next();
  };
}

/**
 * Health check for OAuth endpoints
 */
export function createOAuthHealthCheck(config: OAuthServerConfig) {
  return (_req: Request, res: Response) => {
    try {
      const health = {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        oauth: {
          issuer: config.issuer,
          discovery_endpoints: {
            authorization_server: `${config.baseUrl}/.well-known/oauth-authorization-server`,
            protected_resource: `${config.baseUrl}/.well-known/oauth-protected-resource`,
          },
          auth0: {
            domain: config.auth0.domain,
            jwks_uri: config.auth0.jwksUri,
          },
        },
      };

      res.json(health);
    } catch (error) {
      logger.error('OAuth health check failed:', error);
      res.status(500).json({ 
        status: 'unhealthy', 
        error: 'OAuth configuration error' 
      });
    }
  };
}

/**
 * CORS configuration for OAuth endpoints
 */
export function createOAuthCorsConfig(config: OAuthServerConfig) {
  return {
    origin: (origin: string | undefined, callback: Function) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      
      // Check if origin is in allowed origins
      if (config.allowedOrigins.includes('*') || config.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      
      // For OAuth flows, be more permissive with localhost and development
      if (process.env['NODE_ENV'] === 'development' && 
          (origin.startsWith('http://localhost') || origin.startsWith('https://localhost'))) {
        return callback(null, true);
      }
      
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['WWW-Authenticate'],
  };
}