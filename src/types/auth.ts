import { z } from 'zod';

// OAuth 2.1 Token Types
export interface AccessToken {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string | undefined;
  scope?: string | undefined;
  resource?: string | undefined;
}

export interface TokenInfo {
  sub: string;
  aud: string | string[];
  iss: string;
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  scope?: string;
  client_id?: string;
}

// OAuth Discovery Metadata
export interface AuthorizationServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  revocation_endpoint?: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
  scopes_supported: string[];
  response_types_supported: string[];
  response_modes_supported?: string[];
  grant_types_supported: string[];
  token_endpoint_auth_methods_supported: string[];
  code_challenge_methods_supported: string[];
  subject_types_supported?: string[];
  id_token_signing_alg_values_supported?: string[];
}

export interface ProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  scopes_supported?: string[];
  bearerTokenMethods_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  resource_documentation?: string;
  protected_resources?: string[];
}

// Dynamic Client Registration
export const ClientRegistrationSchema = z.object({
  redirect_uris: z.array(z.string().url()),
  client_name: z.string().optional(),
  client_uri: z.string().url().optional(),
  logo_uri: z.string().url().optional(),
  scope: z.string().optional(),
  contacts: z.array(z.string().email()).optional(),
  tos_uri: z.string().url().optional(),
  policy_uri: z.string().url().optional(),
  jwks_uri: z.string().url().optional(),
  jwks: z.object({}).optional(),
  software_id: z.string().optional(),
  software_version: z.string().optional(),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_post', 'client_secret_basic']).optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
});

export type ClientRegistrationRequest = z.infer<typeof ClientRegistrationSchema>;

export interface ClientRegistrationResponse {
  client_id: string;
  client_secret?: string | undefined;
  client_id_issued_at?: number | undefined;
  client_secret_expires_at?: number | undefined;
  redirect_uris: string[];
  client_name?: string | undefined;
  client_uri?: string | undefined;
  logo_uri?: string | undefined;
  scope?: string | undefined;
  contacts?: string[] | undefined;
  tos_uri?: string | undefined;
  policy_uri?: string | undefined;
  jwks_uri?: string | undefined;
  jwks?: object | undefined;
  software_id?: string | undefined;
  software_version?: string | undefined;
  token_endpoint_auth_method?: string | undefined;
  grant_types?: string[] | undefined;
  response_types?: string[] | undefined;
}

// OAuth Error Types
export interface OAuthError {
  error: string;
  error_description?: string | undefined;
  error_uri?: string | undefined;
  state?: string | undefined;
}

export const OAuthErrorType = {
  INVALID_REQUEST: 'invalid_request',
  INVALID_CLIENT: 'invalid_client',
  INVALID_GRANT: 'invalid_grant',
  UNAUTHORIZED_CLIENT: 'unauthorized_client',
  UNSUPPORTED_GRANT_TYPE: 'unsupported_grant_type',
  INVALID_SCOPE: 'invalid_scope',
  ACCESS_DENIED: 'access_denied',
  UNSUPPORTED_RESPONSE_TYPE: 'unsupported_response_type',
  SERVER_ERROR: 'server_error',
  TEMPORARILY_UNAVAILABLE: 'temporarily_unavailable',
} as const;

// Authorization Request Parameters
export const AuthorizationRequestSchema = z.object({
  response_type: z.literal('code'),
  client_id: z.string(),
  redirect_uri: z.string().url(),
  scope: z.string().optional(),
  state: z.string().optional(),
  code_challenge: z.string(),
  code_challenge_method: z.literal('S256'),
  resource: z.string().optional(),
  audience: z.string().optional(),
});

export type AuthorizationRequest = z.infer<typeof AuthorizationRequestSchema>;

// Token Request Parameters
export const TokenRequestSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string(),
  redirect_uri: z.string().url(),
  client_id: z.string(),
  client_secret: z.string().optional(),
  code_verifier: z.string(),
  resource: z.string().optional(),
  audience: z.string().optional(),
});

export type TokenRequest = z.infer<typeof TokenRequestSchema>;

// Refresh Token Request
export const RefreshTokenRequestSchema = z.object({
  grant_type: z.literal('refresh_token'),
  refresh_token: z.string(),
  client_id: z.string(),
  client_secret: z.string().optional(),
  scope: z.string().optional(),
  resource: z.string().optional(),
});

export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequestSchema>;

// MCP-specific OAuth context
export interface MCPOAuthContext {
  user: TokenInfo;
  token: string;
  scopes: string[];
  client_id: string;
  resource?: string | undefined;
}

// Auth0 Configuration
export interface Auth0Config {
  domain: string;
  clientId: string;
  clientSecret?: string | undefined;
  audience: string;
  issuer: string;
  jwksUri: string;
  algorithms: string[];
}

// OAuth Server Configuration
export interface OAuthServerConfig {
  issuer: string;
  baseUrl: string;
  auth0: Auth0Config;
  tokenLifetime: number;
  refreshTokenLifetime: number;
  requireClientAuthentication: boolean;
  supportedScopes: string[];
  allowedOrigins: string[];
}

// Extended Express Request with OAuth context
declare global {
  namespace Express {
    interface Request {
      oauth?: MCPOAuthContext;
      user?: TokenInfo;
    }
  }
}

export { };