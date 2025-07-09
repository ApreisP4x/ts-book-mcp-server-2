import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { TokenInfo, MCPOAuthContext, Auth0Config, OAuthError, OAuthErrorType } from '../types/auth';
import { createLogger } from '../utils/logger';

const logger = createLogger('OAuth Middleware');

/**
 * Create JWKS client for Auth0 token verification
 */
export function createJWKSClient(auth0Config: Auth0Config) {
  return jwksClient({
    jwksUri: auth0Config.jwksUri,
    cache: true,
    cacheMaxEntries: 5,
    cacheMaxAge: 10 * 60 * 1000, // 10 minutes
    rateLimit: true,
    jwksRequestsPerMinute: 5,
    timeout: 30000,
  });
}

/**
 * Get signing key from JWKS
 */
export function getSigningKey(client: jwksClient.JwksClient, kid: string): Promise<string> {
  return new Promise((resolve, reject) => {
    client.getSigningKey(kid, (err, key) => {
      if (err) {
        logger.error('Error getting signing key:', err);
        reject(err);
      } else {
        const signingKey = key?.getPublicKey();
        if (!signingKey) {
          reject(new Error('No signing key found'));
        } else {
          resolve(signingKey);
        }
      }
    });
  });
}

/**
 * Verify JWT token with Auth0
 */
export async function verifyAuth0Token(
  token: string,
  auth0Config: Auth0Config,
  client: jwksClient.JwksClient,
  expectedAudience?: string
): Promise<TokenInfo> {
  return new Promise((resolve, reject) => {
    // Decode token to get header
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || !decoded.header || !decoded.header.kid) {
      reject(new Error('Invalid token structure'));
      return;
    }

    getSigningKey(client, decoded.header.kid)
      .then(signingKey => {
        jwt.verify(token, signingKey, {
          audience: expectedAudience || auth0Config.audience,
          issuer: auth0Config.issuer,
          algorithms: auth0Config.algorithms as jwt.Algorithm[],
        }, (err, payload) => {
          if (err) {
            logger.error('JWT verification failed:', err);
            reject(err);
          } else {
            logger.debug('JWT verification successful');
            resolve(payload as TokenInfo);
          }
        });
      })
      .catch(reject);
  });
}

/**
 * Extract bearer token from request
 */
export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.substring(7);
}

/**
 * Create OAuth error response
 */
export function createOAuthErrorResponse(
  errorType: string,
  description?: string,
  uri?: string,
  state?: string
): OAuthError {
  return {
    error: errorType,
    error_description: description,
    error_uri: uri,
    state,
  };
}

/**
 * JWT Authentication Middleware
 */
export function createJWTAuthMiddleware(
  auth0Config: Auth0Config,
  jwksClient: jwksClient.JwksClient,
  options: {
    required?: boolean;
    audience?: string;
    scopes?: string[];
  } = {}
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req);
      
      if (!token) {
        if (options.required === false) {
          return next();
        }
        
        logger.debug('No bearer token found in request');
        return res.status(401).json(createOAuthErrorResponse(
          OAuthErrorType.INVALID_REQUEST,
          'Missing or invalid authorization header'
        ));
      }

      // Verify token
      const tokenInfo = await verifyAuth0Token(
        token,
        auth0Config,
        jwksClient,
        options.audience
      );

      // Validate scopes if required
      if (options.scopes && options.scopes.length > 0) {
        const tokenScopes = tokenInfo.scope?.split(' ') || [];
        const hasRequiredScopes = options.scopes.every(scope => 
          tokenScopes.includes(scope)
        );
        
        if (!hasRequiredScopes) {
          logger.debug('Insufficient scopes:', { required: options.scopes, provided: tokenScopes });
          return res.status(403).json(createOAuthErrorResponse(
            OAuthErrorType.INVALID_SCOPE,
            'Insufficient scope for this resource'
          ));
        }
      }

      // Add OAuth context to request
      const oauthContext: MCPOAuthContext = {
        user: tokenInfo,
        token,
        scopes: tokenInfo.scope?.split(' ') || [],
        client_id: tokenInfo.client_id || 'unknown',
        resource: options.audience,
      };

      req.oauth = oauthContext;
      req.user = tokenInfo;
      
      logger.debug('Authentication successful', { 
        sub: tokenInfo.sub, 
        client_id: tokenInfo.client_id,
        scopes: oauthContext.scopes 
      });
      
      next();
    } catch (error) {
      logger.error('JWT authentication failed:', error);
      
      // Handle specific JWT errors
      if (error instanceof jwt.TokenExpiredError) {
        return res.status(401).json(createOAuthErrorResponse(
          OAuthErrorType.INVALID_GRANT,
          'Token has expired'
        ));
      } else if (error instanceof jwt.JsonWebTokenError) {
        return res.status(401).json(createOAuthErrorResponse(
          OAuthErrorType.INVALID_GRANT,
          'Invalid token'
        ));
      } else if (error instanceof jwt.NotBeforeError) {
        return res.status(401).json(createOAuthErrorResponse(
          OAuthErrorType.INVALID_GRANT,
          'Token not active yet'
        ));
      }
      
      return res.status(401).json(createOAuthErrorResponse(
        OAuthErrorType.INVALID_GRANT,
        'Token verification failed'
      ));
    }
  };
}

/**
 * Resource-specific authentication middleware
 */
export function createResourceAuthMiddleware(
  auth0Config: Auth0Config,
  jwksClient: jwksClient.JwksClient,
  resourceUri: string,
  requiredScopes: string[] = []
) {
  return createJWTAuthMiddleware(auth0Config, jwksClient, {
    required: true,
    audience: resourceUri,
    scopes: requiredScopes,
  });
}

/**
 * Optional authentication middleware
 */
export function createOptionalAuthMiddleware(
  auth0Config: Auth0Config,
  jwksClient: jwksClient.JwksClient
) {
  return createJWTAuthMiddleware(auth0Config, jwksClient, {
    required: false,
  });
}

/**
 * Scope validation middleware
 */
export function requireScopes(requiredScopes: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.oauth) {
      return res.status(401).json(createOAuthErrorResponse(
        OAuthErrorType.INVALID_REQUEST,
        'Authentication required'
      ));
    }

    const userScopes = req.oauth.scopes;
    const hasRequiredScopes = requiredScopes.every(scope => 
      userScopes.includes(scope)
    );

    if (!hasRequiredScopes) {
      logger.debug('Insufficient scopes for resource:', { 
        required: requiredScopes, 
        provided: userScopes 
      });
      return res.status(403).json(createOAuthErrorResponse(
        OAuthErrorType.INVALID_SCOPE,
        'Insufficient scope for this resource'
      ));
    }

    return next();
  };
}

/**
 * Audience validation middleware
 */
export function requireAudience(expectedAudience: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.oauth) {
      return res.status(401).json(createOAuthErrorResponse(
        OAuthErrorType.INVALID_REQUEST,
        'Authentication required'
      ));
    }

    const tokenAudience = req.oauth.user.aud;
    const audiences = Array.isArray(tokenAudience) ? tokenAudience : [tokenAudience];

    if (!audiences.includes(expectedAudience)) {
      logger.debug('Invalid audience:', { expected: expectedAudience, provided: audiences });
      return res.status(403).json(createOAuthErrorResponse(
        OAuthErrorType.INVALID_GRANT,
        'Token not valid for this resource'
      ));
    }

    return next();
  };
}