# OAuth Development Mode - MCP Inspector PKCE Bug Workaround

## ⚠️ IMPORTANT SECURITY WARNING

**This document describes a development-only workaround for a known bug in the MCP Inspector. This bypass should NEVER be used in production environments.**

## The Problem

The MCP Inspector (version 0.16.0) has a **PKCE (Proof Key for Code Exchange) implementation bug** where it:

1. ✅ **Correctly generates** `code_challenge` during authorization
2. ❌ **Fails to send** the corresponding `code_verifier` during token exchange

This violates the OAuth 2.1 specification and the MCP authorization requirements, preventing successful OAuth flow completion.

## Evidence

From our server logs:
```
2025-07-09 10:59:25 [INFO] Auth0OAuth: Exchanging authorization code {"hasCodeVerifier":false}
2025-07-09 10:59:25 [ERROR] Auth0OAuth: PKCE verification failed: code_verifier is required
```

The MCP Inspector sends:
- Authorization request: `code_challenge=BbdTDNN5TCdRwmkgJGM_WEs9DOakCRUQfwBOa-SzSAc`
- Token exchange request: **No `code_verifier` parameter**

## Research Confirmation

Based on internet research, this is a known issue in the MCP ecosystem:
- Multiple OAuth-related bugs reported in MCP Inspector throughout 2025
- Active development on OAuth implementation with ongoing fixes
- PKCE is mandatory per MCP specification: "MCP clients MUST implement PKCE according to OAuth 2.1 Section 7.5.2"

## The Workaround

### Environment Variable
```bash
# .env file
OAUTH_DEV_MODE=true  # DEVELOPMENT ONLY - NEVER USE IN PRODUCTION
```

### Implementation Details

When `OAUTH_DEV_MODE=true`:
1. Server checks if `code_verifier` is provided
2. If missing, logs prominent warnings about the bypass
3. Generates access token without PKCE verification
4. Continues with OAuth flow completion

### Security Implications

**⚠️ THIS BYPASSES CRITICAL SECURITY PROTECTIONS:**
- **PKCE prevents authorization code interception attacks**
- **Without PKCE, the OAuth flow is vulnerable to man-in-the-middle attacks**
- **This should only be used for development testing**

## Usage Instructions

### 1. Enable Development Mode
```bash
# In your .env file
OAUTH_DEV_MODE=true
```

### 2. Restart OAuth Server
```bash
npm run dev:auth-server
```

### 3. Test with MCP Inspector
The OAuth flow should now complete successfully with warnings:
```
🚨 DEVELOPMENT MODE: PKCE verification bypassed due to missing code_verifier
🚨 This is a workaround for MCP Inspector PKCE bug - DO NOT USE IN PRODUCTION
🚨 MCP Inspector bug: generates code_challenge but does not send code_verifier
```

### 4. Production Deployment
**ENSURE `OAUTH_DEV_MODE` is set to `false` or removed entirely for production**

## Proper PKCE Flow (Reference)

For future reference, the correct PKCE flow should be:

1. **Client generates** `code_verifier` (43-128 characters, cryptographically random)
2. **Client creates** `code_challenge = base64url(sha256(code_verifier))`
3. **Authorization request** includes `code_challenge` and `code_challenge_method=S256`
4. **Token exchange request** includes the original `code_verifier`
5. **Server verifies** `base64url(sha256(code_verifier)) === stored_code_challenge`

## Resolution

This workaround should be removed once:
1. MCP Inspector fixes the PKCE implementation bug
2. The Inspector correctly sends `code_verifier` during token exchange
3. The OAuth flow works without bypass

## Reporting the Bug

Consider reporting this issue to the MCP Inspector maintainers:
- Repository: https://github.com/modelcontextprotocol/inspector
- Issue: MCP Inspector not sending `code_verifier` in OAuth token exchange requests
- Version: 0.16.0 (as of July 2025)

---

**Remember: This is a temporary development workaround. Always use proper PKCE validation in production environments.**