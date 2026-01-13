import jwt from 'jsonwebtoken';
import jwksRsa from 'jwks-rsa';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { OAuthTokenVerifier } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { createLogger } from '../utils/logger';
import { getStytchSessionValidator } from './stytch-session-validator';

const logger = createLogger('JWKSVerifier');

interface JWKSVerifierConfig {
  jwksUri: string;
  issuer: string;
  audience?: string | undefined;
  algorithms?: string[];
}

interface JWTPayload {
  sub: string;
  iss: string;
  aud?: string | string[];
  exp: number;
  iat: number;
  scope?: string;
  client_id?: string;
  [key: string]: any;
}

/**
 * JWKS-based JWT verifier for OAuth 2.1 protected resources
 * Validates JWTs using public keys from a JWKS endpoint
 */
export class JWKSVerifier implements OAuthTokenVerifier {
  private jwksClient: jwksRsa.JwksClient;
  private config: JWKSVerifierConfig;

  constructor(config: JWKSVerifierConfig) {
    this.config = {
      algorithms: ['RS256'],
      ...config
    };

    // Create JWKS client to fetch public keys
    this.jwksClient = jwksRsa({
      jwksUri: this.config.jwksUri,
      requestHeaders: {}, // Optional headers for JWKS requests
      timeout: 30000, // 30 seconds timeout
      rateLimit: true,
      jwksRequestsPerMinute: 10,
      cache: true,
      cacheMaxEntries: 20, // Sized for production key rotation resilience
      cacheMaxAge: 600000 // 10 minutes
    });

    logger.info('JWKS Verifier initialized', {
      jwksUri: this.config.jwksUri,
      issuer: this.config.issuer,
      audience: this.config.audience,
      algorithms: this.config.algorithms
    });
  }

  /**
   * Get signing key for JWT verification
   */
  private getKey = (header: jwt.JwtHeader, callback: jwt.SigningKeyCallback): void => {
    this.jwksClient.getSigningKey(header.kid as string, (err, key) => {
      if (err) {
        logger.error('Error getting signing key from JWKS', {
          kid: header.kid,
          error: err.message
        });
        callback(err);
        return;
      }

      if (!key) {
        const error = new Error('No key found');
        logger.error('No key found for kid', { kid: header.kid });
        callback(error);
        return;
      }

      const signingKey = key.getPublicKey();
      if (!signingKey) {
        const error = new Error('No public key found');
        logger.error('No public key found for kid', { kid: header.kid });
        callback(error);
        return;
      }

      logger.debug('Retrieved signing key for JWT verification', {
        kid: header.kid,
        keyType: 'RSA'
      });

      callback(null, signingKey);
    });
  };

  /**
   * Verify JWT access token using JWKS
   */
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    try {
      logger.debug('Verifying JWT token', {
        tokenPreview: token.substring(0, 20) + '...',
        timestamp: new Date().toISOString()
      });

      // Verify JWT with JWKS public key
      const decoded = await new Promise<JWTPayload>((resolve, reject) => {
        jwt.verify(
          token,
          this.getKey,
          {
            issuer: this.config.issuer,
            audience: this.config.audience || undefined,
            algorithms: this.config.algorithms as jwt.Algorithm[]
          },
          (err, decoded) => {
            if (err) {
              logger.error('JWT verification failed', {
                error: err.message,
                name: err.name,
                tokenPreview: token.substring(0, 20) + '...'
              });
              reject(err);
            } else {
              resolve(decoded as JWTPayload);
            }
          }
        );
      });

      logger.debug('JWT verification successful', {
        sub: decoded.sub,
        iss: decoded.iss,
        aud: decoded.aud,
        exp: decoded.exp,
        expiresAt: new Date(decoded.exp * 1000).toISOString(),
        currentTime: new Date().toISOString(),
        scope: decoded.scope,
        clientId: decoded.client_id
      });

      // Extract scopes from token
      logger.info('🔍 Raw JWT scope parsing', {
        rawScope: decoded.scope,
        scopeType: typeof decoded.scope,
        scopeLength: decoded.scope?.length || 0
      });
      
      const scopes = decoded.scope ? decoded.scope.split(' ').filter(s => s.trim().length > 0) : [];
      
      logger.info('📋 Parsed JWT scopes', {
        parsedScopes: scopes,
        scopeCount: scopes.length,
        containsMcpTools: scopes.includes('mcp:tools'),
        containsMcpAccess: scopes.includes('mcp:access')
      });

      // Create AuthInfo object
      const authInfo: AuthInfo = {
        token,
        clientId: decoded.client_id || decoded.sub, // Use sub as fallback for clientId
        scopes,
        expiresAt: decoded.exp,
        extra: {
          sub: decoded.sub,
          iss: decoded.iss,
          aud: decoded.aud,
          iat: decoded.iat,
          // Include any additional claims
          ...Object.fromEntries(
            Object.entries(decoded).filter(([key]) => 
              !['sub', 'iss', 'aud', 'exp', 'iat', 'scope', 'client_id'].includes(key)
            )
          )
        }
      };

      // Add resource if audience is present
      if (decoded.aud) {
        const audience = Array.isArray(decoded.aud) ? decoded.aud[0] : decoded.aud;
        if (audience) {
          try {
            (authInfo as any).resource = new URL(audience);
          } catch (urlError) {
            // If audience is not a valid URL, just store as string
            (authInfo as any).resource = audience;
          }
        }
      }

      logger.info('JWT token verified successfully', {
        sub: decoded.sub,
        clientId: authInfo.clientId,
        scopes: authInfo.scopes,
        expiresAt: new Date((authInfo.expiresAt || 0) * 1000).toISOString()
      });

      return authInfo;

    } catch (error) {
      // Handle expired tokens specially - try to refresh via Stytch API
      if (error instanceof jwt.TokenExpiredError) {
        logger.info('JWT token expired - attempting to refresh via Stytch API', {
          tokenPreview: token.substring(0, 20) + '...',
          expiredAt: error.expiredAt
        });

        try {
          const sessionValidator = getStytchSessionValidator();

          if (!sessionValidator.isConfigured()) {
            logger.warn('Stytch session validator not configured - cannot refresh expired token');
            throw new Error('JWT token has expired and cannot be refreshed');
          }

          const { authInfo } = await sessionValidator.refreshExpiredJwt(token);

          logger.info('Successfully refreshed expired JWT', {
            clientId: authInfo.clientId,
            scopes: authInfo.scopes,
            newExpiresAt: authInfo.expiresAt ? new Date(authInfo.expiresAt * 1000).toISOString() : 'unknown'
          });

          return authInfo;
        } catch (refreshError) {
          logger.error('Failed to refresh expired JWT', {
            error: refreshError instanceof Error ? refreshError.message : 'Unknown error',
            tokenPreview: token.substring(0, 20) + '...'
          });
          throw new Error(`JWT token expired and refresh failed: ${refreshError instanceof Error ? refreshError.message : 'Unknown error'}`);
        }
      }

      logger.error('JWT verification error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        tokenPreview: token.substring(0, 20) + '...'
      });

      // Provide more specific error messages for other errors
      if (error instanceof jwt.JsonWebTokenError) {
        throw new Error(`Invalid JWT: ${error.message}`);
      } else if (error instanceof jwt.NotBeforeError) {
        throw new Error('JWT token not active yet');
      } else {
        throw new Error(`JWT verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }
  }
}

/**
 * Create JWKS verifier from Stytch configuration
 */
export function createStytchJWKSVerifier(): JWKSVerifier {
  const stytchDomain = process.env['STYTCH_DOMAIN'];
  const stytchProjectId = process.env['STYTCH_PROJECT_ID'];

  if (!stytchDomain || !stytchProjectId) {
    throw new Error('STYTCH_DOMAIN and STYTCH_PROJECT_ID environment variables are required');
  }

  const jwksUri = `${stytchDomain}/.well-known/jwks.json`;
  
  return new JWKSVerifier({
    jwksUri,
    issuer: stytchDomain,
    audience: stytchProjectId,
    algorithms: ['RS256']
  });
}

