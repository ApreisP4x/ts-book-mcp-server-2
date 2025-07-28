import { Response } from 'express';
import { randomUUID, createHash } from 'crypto';
import jwt from 'jsonwebtoken';
import { 
  OAuthServerProvider, 
  AuthorizationParams 
} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { 
  OAuthClientInformationFull, 
  OAuthTokens 
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { createLogger } from '../utils/logger';
import { PersistentClientStore } from './persistent-client-store';

const logger = createLogger('Auth0OAuth');

export interface Auth0Config {
  domain: string;
  clientId: string;
  clientSecret: string;
  audience: string;
  issuer: string;
  jwksUri: string;
}

export interface AuthorizationCode {
  client: OAuthClientInformationFull;
  params: AuthorizationParams;
  authorizationCode: string;
  expiresAt: number;
}

export interface StoredRefreshToken {
  token: string;
  clientId: string;
  scopes: string[];
  resource?: string;
  issuedAt: number;
  expiresAt: number;
  rotationCount: number;
}

/**
 * Auth0-compatible OAuth Server Provider for MCP
 * Implements 2025 MCP OAuth specification with PKCE and Resource Indicators
 */
export class Auth0OAuthServerProvider implements OAuthServerProvider {
  private auth0Config: Auth0Config;
  // private jwksClient: jwksClient.JwksClient; // For future JWT verification
  private authorizationCodes: Map<string, AuthorizationCode> = new Map();
  private refreshTokens: Map<string, StoredRefreshToken> = new Map();
  private baseUrl: string;
  
  public clientsStore: OAuthRegisteredClientsStore;
  
  // Skip local PKCE validation in MCP SDK - we handle it ourselves
  public skipLocalPkceValidation = true;

  constructor(
    auth0Config: Auth0Config,
    clientsStore: OAuthRegisteredClientsStore,
    baseUrl: string
  ) {
    this.auth0Config = auth0Config;
    this.clientsStore = clientsStore;
    this.baseUrl = baseUrl;
    
    // Load refresh tokens from persistent storage if the clientsStore has persistence
    if (clientsStore instanceof PersistentClientStore) {
      this.loadRefreshTokensFromPersistence(clientsStore);
    }
    
    // TODO: Initialize JWKS client for production JWT verification
    // this.jwksClient = jwksClient({
    //   jwksUri: auth0Config.jwksUri,
    //   requestHeaders: {},
    //   timeout: 30000,
    // });
  }

  /**
   * Redirects user to Auth0 for authorization with PKCE and Resource Indicators
   */
  async authorize(
    client: OAuthClientInformationFull, 
    params: AuthorizationParams, 
    res: Response
  ): Promise<void> {
    try {
      logger.info('Starting Auth0 authorization flow', {
        clientId: client.client_id,
        scopes: params.scopes,
        resource: params.resource?.toString()
      });

      // Generate authorization code for our system
      const authorizationCode = randomUUID();
      
      // Store authorization details
      this.authorizationCodes.set(authorizationCode, {
        client,
        params,
        authorizationCode,
        expiresAt: Date.now() + 600000, // 10 minutes
      });

      // Build Auth0 authorization URL
      const auth0AuthUrl = new URL('/authorize', `https://${this.auth0Config.domain}`);
      
      // Add required OAuth 2.1 parameters
      auth0AuthUrl.searchParams.set('response_type', 'code');
      auth0AuthUrl.searchParams.set('client_id', this.auth0Config.clientId);
      auth0AuthUrl.searchParams.set('scope', 'openid profile email');
      auth0AuthUrl.searchParams.set('audience', this.auth0Config.audience);
      
      // PKCE parameters (REQUIRED for 2025 MCP spec)
      auth0AuthUrl.searchParams.set('code_challenge', params.codeChallenge);
      auth0AuthUrl.searchParams.set('code_challenge_method', 'S256');
      
      // Resource Indicators (REQUIRED for 2025 MCP spec)
      if (params.resource) {
        auth0AuthUrl.searchParams.set('resource', params.resource.toString());
      }
      
      // State parameter includes our authorization code
      const state = JSON.stringify({
        authorizationCode,
        originalState: params.state,
        redirectUri: params.redirectUri
      });
      auth0AuthUrl.searchParams.set('state', state);
      
      // Redirect URI - Auth0 will redirect back to our callback
      auth0AuthUrl.searchParams.set('redirect_uri', `${this.baseUrl}/oauth/callback`);

      logger.info('Redirecting to Auth0', { 
        url: auth0AuthUrl.toString(),
        authCode: authorizationCode
      });

      res.redirect(auth0AuthUrl.toString());
      
    } catch (error) {
      logger.error('Authorization error:', error);
      res.status(500).json({
        error: 'server_error',
        error_description: 'Internal authorization error'
      });
    }
  }

  /**
   * Returns the PKCE challenge for the given authorization code
   */
  async challengeForAuthorizationCode(
    client: OAuthClientInformationFull, 
    authorizationCode: string
  ): Promise<string> {
    const codeData = this.authorizationCodes.get(authorizationCode);
    
    if (!codeData) {
      throw new Error('Invalid authorization code');
    }
    
    if (codeData.client.client_id !== client.client_id) {
      throw new Error('Authorization code not issued to this client');
    }
    
    if (Date.now() > codeData.expiresAt) {
      this.authorizationCodes.delete(authorizationCode);
      throw new Error('Authorization code expired');
    }
    
    return codeData.params.codeChallenge;
  }

  /**
   * Exchanges authorization code for access token via Auth0
   */
  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string,
    codeVerifier?: string,
    _redirectUri?: string,
    resource?: URL
  ): Promise<OAuthTokens> {
    try {
      logger.info('🔄 Starting token exchange process', {
        clientId: client.client_id,
        clientName: client.client_name,
        authCode: authorizationCode.substring(0, 8) + '...',
        hasCodeVerifier: !!codeVerifier,
        codeVerifierLength: codeVerifier?.length,
        resource: resource?.toString(),
        redirectUri: _redirectUri,
        timestamp: new Date().toISOString()
      });

      // Get stored authorization data
      const codeData = this.authorizationCodes.get(authorizationCode);
      if (!codeData) {
        logger.error('Authorization code not found', {
          requestedCode: authorizationCode,
          availableCodes: Array.from(this.authorizationCodes.keys()),
          totalCodes: this.authorizationCodes.size
        });
        throw new Error('Invalid authorization code');
      }
      
      logger.debug('Found authorization code data', {
        codeExpiresAt: codeData.expiresAt,
        currentTime: Date.now(),
        codeChallenge: codeData.params.codeChallenge,
        clientId: codeData.client.client_id
      });

      if (codeData.client.client_id !== client.client_id) {
        throw new Error('Authorization code not issued to this client');
      }

      if (Date.now() > codeData.expiresAt) {
        this.authorizationCodes.delete(authorizationCode);
        throw new Error('Authorization code expired');
      }

      // Verify PKCE (REQUIRED)
      const isDevelopmentMode = process.env['OAUTH_DEV_MODE'] === 'true';
      
      logger.info('🔐 Starting PKCE verification', {
        hasCodeVerifier: !!codeVerifier,
        codeVerifierLength: codeVerifier?.length,
        storedChallenge: codeData.params.codeChallenge,
        isDevelopmentMode,
        clientId: client.client_id
      });
      
      if (!codeVerifier) {
        if (isDevelopmentMode) {
          logger.warn('🚨 DEVELOPMENT MODE: PKCE verification bypassed due to missing code_verifier');
          logger.warn('🚨 This is a workaround for MCP Inspector PKCE bug - DO NOT USE IN PRODUCTION');
          logger.warn('🚨 MCP Inspector bug: generates code_challenge but does not send code_verifier');
          
          // In development mode, skip PKCE verification and generate a demo token
          const accessToken = this.generateAccessToken(
            client.client_id,
            codeData.params.scopes || ['mcp:access'],
            resource || codeData.params.resource
          );

          const tokens: OAuthTokens = {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: 3600,
            scope: (codeData.params.scopes || []).join(' ')
          };

          logger.warn('🚨 DEVELOPMENT MODE: Token generated without PKCE verification');
          this.authorizationCodes.delete(authorizationCode);
          return tokens;
        } else {
          logger.error('PKCE verification failed: code_verifier is required');
          throw new Error('code_verifier is required');
        }
      }

      const expectedChallenge = createHash('sha256')
        .update(codeVerifier)
        .digest('base64url');
      
      logger.debug('PKCE verification', {
        providedVerifier: codeVerifier.substring(0, 8) + '...',
        expectedChallenge,
        storedChallenge: codeData.params.codeChallenge,
        challengeMatch: expectedChallenge === codeData.params.codeChallenge
      });
      
      if (expectedChallenge !== codeData.params.codeChallenge) {
        logger.error('PKCE verification failed: code_verifier does not match challenge');
        throw new Error('Invalid code_verifier');
      }

      // Clean up used authorization code
      this.authorizationCodes.delete(authorizationCode);
      
      logger.info('✅ PKCE verification successful, generating access token', {
        clientId: client.client_id,
        scopes: codeData.params.scopes,
        resource: resource?.toString() || codeData.params.resource?.toString()
      });

      // Generate both access and refresh tokens
      const scopes = codeData.params.scopes || ['mcp:access'];
      const targetResource = resource || codeData.params.resource;
      
      const accessToken = this.generateAccessToken(
        client.client_id,
        scopes,
        targetResource
      );

      const refreshToken = this.generateRefreshToken(
        client.client_id,
        scopes,
        targetResource?.toString()
      );

      const tokens: OAuthTokens = {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 180, // 3 minutes for testing
        scope: scopes.join(' '),
        refresh_token: refreshToken
      };

      logger.info('🎉 Successfully exchanged authorization code for tokens', {
        tokenType: tokens.token_type,
        expiresIn: tokens.expires_in,
        scope: tokens.scope,
        accessTokenPreview: accessToken.substring(0, 20) + '...'
      });
      
      return tokens;

    } catch (error) {
      logger.error('❌ Token exchange failed', {
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
          stack: error.stack
        } : error,
        errorType: typeof error,
        errorString: String(error),
        clientId: client.client_id,
        clientName: client.client_name,
        authCode: authorizationCode.substring(0, 8) + '...',
        hasCodeVerifier: !!codeVerifier,
        resource: resource?.toString(),
        timestamp: new Date().toISOString(),
        availableCodes: Array.from(this.authorizationCodes.keys()).map(code => code.substring(0, 8) + '...'),
        totalCodes: this.authorizationCodes.size
      });
      
      // Re-throw with more context
      if (error instanceof Error) {
        throw new Error(`Token exchange failed: ${error.message}`);
      } else {
        throw new Error(`Token exchange failed: ${String(error)}`);
      }
    }
  }

  /**
   * Exchanges refresh token for new access token with mandatory rotation
   */
  async exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
    scopes?: string[],
    resource?: URL
  ): Promise<OAuthTokens> {
    try {
      logger.info('🔄 Starting refresh token exchange', {
        clientId: client.client_id,
        clientName: client.client_name,
        refreshTokenPreview: refreshToken.substring(0, 8) + '...',
        requestedScopes: scopes,
        requestedResource: resource?.toString(),
        timestamp: new Date().toISOString()
      });

      // Get stored refresh token data
      const tokenData = this.refreshTokens.get(refreshToken);
      if (!tokenData) {
        logger.error('❌ Refresh token not found', {
          tokenPreview: refreshToken.substring(0, 8) + '...',
          clientId: client.client_id,
          availableTokens: this.refreshTokens.size
        });
        throw new Error('Invalid refresh token');
      }

      // Verify client binding
      if (tokenData.clientId !== client.client_id) {
        logger.error('❌ Refresh token client mismatch', {
          tokenClient: tokenData.clientId,
          requestClient: client.client_id,
          tokenPreview: refreshToken.substring(0, 8) + '...'
        });
        throw new Error('Refresh token not issued to this client');
      }

      // Check expiration
      const currentTime = Math.floor(Date.now() / 1000);
      if (currentTime > tokenData.expiresAt) {
        logger.error('❌ Refresh token expired', {
          expiredAt: new Date(tokenData.expiresAt * 1000).toISOString(),
          currentTime: new Date(currentTime * 1000).toISOString(),
          expiredSince: currentTime - tokenData.expiresAt + ' seconds ago',
          tokenPreview: refreshToken.substring(0, 8) + '...'
        });
        // Remove expired token
        this.refreshTokens.delete(refreshToken);
        this.removeRefreshTokenFromPersistence(refreshToken);
        throw new Error('Refresh token expired');
      }

      // Use original scopes if none specified (or validate requested scopes are subset)
      const finalScopes = scopes || tokenData.scopes;
      const finalResource = resource?.toString() || tokenData.resource;

      // Validate requested scopes are subset of original granted scopes
      if (scopes) {
        const invalidScopes = scopes.filter(scope => !tokenData.scopes.includes(scope));
        if (invalidScopes.length > 0) {
          logger.error('❌ Invalid scope requested', {
            requestedScopes: scopes,
            grantedScopes: tokenData.scopes,
            invalidScopes,
            clientId: client.client_id
          });
          throw new Error('Requested scopes exceed granted scopes');
        }
      }

      // MANDATORY ROTATION: Remove old refresh token before generating new one
      this.refreshTokens.delete(refreshToken);
      this.removeRefreshTokenFromPersistence(refreshToken);

      logger.info('✅ Refresh token validated, generating new tokens', {
        clientId: client.client_id,
        originalScopes: tokenData.scopes,
        finalScopes,
        finalResource,
        rotationCount: tokenData.rotationCount + 1
      });

      // Generate new access token
      const newAccessToken = this.generateAccessToken(
        client.client_id,
        finalScopes,
        finalResource ? new URL(finalResource) : undefined
      );

      // Generate new refresh token (with incremented rotation count)
      const newRefreshToken = this.generateRotatedRefreshToken(
        client.client_id,
        finalScopes,
        finalResource,
        tokenData.rotationCount + 1
      );

      const tokens: OAuthTokens = {
        access_token: newAccessToken,
        token_type: 'Bearer',
        expires_in: 180, // 3 minutes for testing
        scope: finalScopes.join(' '),
        refresh_token: newRefreshToken
      };

      logger.info('🎉 Successfully exchanged refresh token', {
        clientId: client.client_id,
        tokenType: tokens.token_type,
        expiresIn: tokens.expires_in,
        scope: tokens.scope,
        rotationCount: tokenData.rotationCount + 1,
        newAccessTokenPreview: newAccessToken.substring(0, 20) + '...',
        newRefreshTokenPreview: newRefreshToken.substring(0, 8) + '...'
      });

      return tokens;

    } catch (error) {
      logger.error('❌ Refresh token exchange failed', {
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
          stack: error.stack
        } : error,
        clientId: client.client_id,
        refreshTokenPreview: refreshToken.substring(0, 8) + '...',
        timestamp: new Date().toISOString()
      });

      throw new Error(`Refresh token exchange failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Verifies access token and returns auth information
   */
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    try {
      logger.debug('🔍 Starting token verification', {
        tokenLength: token.length,
        tokenPreview: token.substring(0, 20) + '...',
        timestamp: new Date().toISOString()
      });

      // For demo purposes, we'll decode our own tokens
      // In production, verify JWT signature with Auth0 JWKS
      const decoded = jwt.decode(token, { complete: true }) as any;
      
      if (!decoded) {
        logger.error('❌ Token decode failed: Invalid token format', {
          token: token.substring(0, 50) + '...',
          tokenType: typeof token,
          tokenLength: token.length
        });
        throw new Error('Invalid token format');
      }

      const payload = decoded.payload;
      
      logger.debug('📋 Token payload decoded', {
        iss: payload.iss,
        sub: payload.sub,
        aud: payload.aud,
        azp: payload.azp,
        clientId: payload.client_id,
        scope: payload.scope,
        iat: payload.iat,
        exp: payload.exp,
        currentTime: Math.floor(Date.now() / 1000),
        timeUntilExpiry: payload.exp ? payload.exp - Math.floor(Date.now() / 1000) : 'no exp'
      });
      
      // Check expiration
      const currentTime = Math.floor(Date.now() / 1000);
      if (payload.exp && payload.exp < currentTime) {
        logger.error('❌ Token expired', {
          expiredAt: new Date(payload.exp * 1000).toISOString(),
          currentTime: new Date(currentTime * 1000).toISOString(),
          expiredSince: currentTime - payload.exp + ' seconds ago'
        });
        throw new Error('Token expired');
      }

      const authInfo: AuthInfo = {
        token,
        clientId: payload.azp || payload.client_id,
        scopes: payload.scope ? payload.scope.split(' ') : [],
        expiresAt: payload.exp,
        ...(payload.aud ? { resource: new URL(payload.aud) } : {}),
        extra: {
          sub: payload.sub,
          auth0_user_id: payload.sub
        }
      };

      logger.info('✅ Token verification successful', {
        clientId: authInfo.clientId,
        scopes: authInfo.scopes,
        expiresAt: authInfo.expiresAt ? new Date(authInfo.expiresAt * 1000).toISOString() : 'never',
        resource: authInfo.resource?.toString()
      });

      return authInfo;

    } catch (error) {
      logger.error('❌ Token verification error:', {
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
          stack: error.stack
        } : error,
        errorType: typeof error,
        errorString: String(error),
        tokenPreview: token.substring(0, 20) + '...',
        timestamp: new Date().toISOString()
      });
      throw new Error('Invalid or expired token');
    }
  }

  /**
   * Generate a demo access token (for development/demo purposes)
   * In production, use Auth0's tokens directly
   */
  private generateAccessToken(
    clientId: string,
    scopes: string[],
    resource?: URL
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = 180; // 3 minutes for testing
    const exp = now + expiresIn;

    const payload = {
      iss: this.auth0Config.issuer,
      sub: `client:${clientId}`,
      aud: resource?.toString() || this.auth0Config.audience,
      azp: clientId,
      scope: scopes.join(' '),
      iat: now,
      exp: exp,
      client_id: clientId
    };

    logger.info('🎫 Generating access token', {
      clientId,
      scopes,
      resource: resource?.toString(),
      issuedAt: new Date(now * 1000).toISOString(),
      expiresAt: new Date(exp * 1000).toISOString(),
      expiresIn: `${expiresIn} seconds`,
      tokenLifetime: '3 minutes'
    });

    // Sign with a demo secret (use Auth0's keys in production)
    return jwt.sign(payload, 'demo-secret', { algorithm: 'HS256' });
  }

  /**
   * Generate and store a refresh token
   */
  private generateRefreshToken(
    clientId: string,
    scopes: string[],
    resource?: string
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const refreshTokenLifetime = 2592000; // 30 days
    const token = randomUUID();

    const refreshTokenData: StoredRefreshToken = {
      token,
      clientId,
      scopes,
      issuedAt: now,
      expiresAt: now + refreshTokenLifetime,
      rotationCount: 0
    };

    // Add resource if provided
    if (resource) {
      refreshTokenData.resource = resource;
    }

    // Store refresh token in memory and persistence
    this.refreshTokens.set(token, refreshTokenData);
    this.persistRefreshToken(token, refreshTokenData);

    logger.info('🔄 Generated refresh token', {
      clientId,
      scopes,
      resource,
      tokenPreview: token.substring(0, 8) + '...',
      issuedAt: new Date(now * 1000).toISOString(),
      expiresAt: new Date(refreshTokenData.expiresAt * 1000).toISOString(),
      lifetime: '30 days'
    });

    return token;
  }

  /**
   * Generate a rotated refresh token (for token rotation)
   */
  private generateRotatedRefreshToken(
    clientId: string,
    scopes: string[],
    resource?: string,
    rotationCount: number = 0
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const refreshTokenLifetime = 2592000; // 30 days
    const token = randomUUID();

    const refreshTokenData: StoredRefreshToken = {
      token,
      clientId,
      scopes,
      issuedAt: now,
      expiresAt: now + refreshTokenLifetime,
      rotationCount
    };

    // Add resource if provided
    if (resource) {
      refreshTokenData.resource = resource;
    }

    // Store refresh token in memory and persistence
    this.refreshTokens.set(token, refreshTokenData);
    this.persistRefreshToken(token, refreshTokenData);

    logger.info('🔄 Generated rotated refresh token', {
      clientId,
      scopes,
      resource,
      rotationCount,
      tokenPreview: token.substring(0, 8) + '...',
      issuedAt: new Date(now * 1000).toISOString(),
      expiresAt: new Date(refreshTokenData.expiresAt * 1000).toISOString(),
      lifetime: '30 days'
    });

    return token;
  }

  /**
   * Handle Auth0 callback and redirect back to client
   */
  async handleAuth0Callback(
    _auth0Code: string,
    state: string,
    res: Response
  ): Promise<void> {
    try {
      logger.info('Handling Auth0 callback');

      // Parse state to get our authorization code and client redirect URI
      const stateData = JSON.parse(state);
      const { authorizationCode, originalState, redirectUri } = stateData;

      // Verify authorization code exists
      const codeData = this.authorizationCodes.get(authorizationCode);
      if (!codeData) {
        throw new Error('Invalid authorization code in callback');
      }

      // Build redirect URL back to client with our authorization code
      const clientRedirectUrl = new URL(redirectUri);
      clientRedirectUrl.searchParams.set('code', authorizationCode);
      
      if (originalState) {
        clientRedirectUrl.searchParams.set('state', originalState);
      }

      logger.info('Redirecting back to client', {
        redirectUrl: clientRedirectUrl.toString()
      });

      res.redirect(clientRedirectUrl.toString());

    } catch (error) {
      logger.error('Auth0 callback error:', error);
      res.status(400).json({
        error: 'invalid_request',
        error_description: 'Invalid callback parameters'
      });
    }
  }

  // ===== REFRESH TOKEN PERSISTENCE METHODS =====

  /**
   * Load refresh tokens from persistent storage
   */
  private loadRefreshTokensFromPersistence(persistentStore: PersistentClientStore): void {
    try {
      // Clean expired tokens first
      persistentStore.cleanExpiredRefreshTokens();
      
      // Load all non-expired tokens into memory
      const allTokens = Object.entries(persistentStore['refreshTokenData']?.refreshTokens || {});
      for (const [token, data] of allTokens) {
        this.refreshTokens.set(token, data);
      }

      logger.info('🔄 Loaded refresh tokens from persistent storage', {
        totalTokens: this.refreshTokens.size,
        source: 'persistent_volume'
      });
    } catch (error) {
      logger.error('❌ Failed to load refresh tokens from persistence', error);
    }
  }

  /**
   * Persist a refresh token to storage
   */
  private persistRefreshToken(token: string, tokenData: StoredRefreshToken): void {
    try {
      if (this.clientsStore instanceof PersistentClientStore) {
        this.clientsStore.saveRefreshToken(token, tokenData);
      }
    } catch (error) {
      logger.error('❌ Failed to persist refresh token', {
        error: error instanceof Error ? error.message : String(error),
        tokenPreview: token.substring(0, 8) + '...',
        clientId: tokenData.clientId
      });
      // Don't throw - persistence failure shouldn't break token generation
    }
  }

  /**
   * Remove a refresh token from persistence
   */
  private removeRefreshTokenFromPersistence(token: string): void {
    try {
      if (this.clientsStore instanceof PersistentClientStore) {
        this.clientsStore.deleteRefreshToken(token);
      }
    } catch (error) {
      logger.error('❌ Failed to remove refresh token from persistence', {
        error: error instanceof Error ? error.message : String(error),
        tokenPreview: token.substring(0, 8) + '...'
      });
      // Don't throw - persistence failure shouldn't break token rotation
    }
  }
}