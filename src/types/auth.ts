/**
 * Minimal auth types for Stytch JWKS integration
 * Only includes types that are actually used in the codebase
 */

// Token info extracted from JWT claims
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

// MCP-specific OAuth context
export interface MCPOAuthContext {
  user: TokenInfo;
  token: string;
  scopes: string[];
  client_id: string;
  resource?: string | undefined;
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