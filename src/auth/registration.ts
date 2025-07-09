import { Request, Response } from 'express';
import crypto from 'crypto';
import { 
  ClientRegistrationResponse, 
  ClientRegistrationSchema,
  OAuthError,
  OAuthServerConfig 
} from '../types/auth';
import { createLogger } from '../utils/logger';

const logger = createLogger('OAuth Registration');

// In-memory storage for registered clients
// In production, use a proper database
const registeredClients = new Map<string, ClientRegistrationResponse>();

/**
 * Generate secure client ID
 */
function generateClientId(): string {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * Generate secure client secret
 */
function generateClientSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Validate redirect URI
 */
function validateRedirectUri(uri: string): boolean {
  try {
    const url = new URL(uri);
    
    // Allow localhost for development
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return true;
    }
    
    // Require HTTPS for production
    if (url.protocol !== 'https:') {
      return false;
    }
    
    // Additional validation rules can be added here
    return true;
  } catch {
    return false;
  }
}

/**
 * Create OAuth error response
 */
function createRegistrationError(
  errorType: string,
  description?: string
): OAuthError {
  return {
    error: errorType,
    error_description: description,
  };
}

/**
 * Dynamic Client Registration Endpoint
 * As per RFC 7591: https://tools.ietf.org/html/rfc7591
 */
export function createRegistrationEndpoint(config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      // Validate request body
      const validationResult = ClientRegistrationSchema.safeParse(req.body);
      if (!validationResult.success) {
        logger.error('Invalid client registration request:', validationResult.error);
        return res.status(400).json(createRegistrationError(
          'invalid_client_metadata',
          'Invalid client metadata'
        ));
      }

      const clientRequest = validationResult.data;
      
      // Validate redirect URIs
      for (const uri of clientRequest.redirect_uris) {
        if (!validateRedirectUri(uri)) {
          logger.error('Invalid redirect URI:', uri);
          return res.status(400).json(createRegistrationError(
            'invalid_redirect_uri',
            `Invalid redirect URI: ${uri}`
          ));
        }
      }

      // Generate client credentials
      const clientId = generateClientId();
      const clientSecret = clientRequest.token_endpoint_auth_method === 'none' 
        ? undefined 
        : generateClientSecret();
      
      const now = Math.floor(Date.now() / 1000);
      const clientSecretExpiresAt = clientSecret 
        ? now + (365 * 24 * 60 * 60) // 1 year
        : undefined;

      // Create client registration response
      const clientResponse: ClientRegistrationResponse = {
        client_id: clientId,
        client_secret: clientSecret,
        client_id_issued_at: now,
        client_secret_expires_at: clientSecretExpiresAt,
        redirect_uris: clientRequest.redirect_uris,
        client_name: clientRequest.client_name,
        client_uri: clientRequest.client_uri,
        logo_uri: clientRequest.logo_uri,
        scope: clientRequest.scope || config.supportedScopes.join(' '),
        contacts: clientRequest.contacts,
        tos_uri: clientRequest.tos_uri,
        policy_uri: clientRequest.policy_uri,
        jwks_uri: clientRequest.jwks_uri,
        jwks: clientRequest.jwks,
        software_id: clientRequest.software_id,
        software_version: clientRequest.software_version,
        token_endpoint_auth_method: clientRequest.token_endpoint_auth_method || 'none',
        grant_types: clientRequest.grant_types || ['authorization_code', 'refresh_token'],
        response_types: clientRequest.response_types || ['code'],
      };

      // Store client registration
      registeredClients.set(clientId, clientResponse);

      logger.info('Client registered successfully', { 
        client_id: clientId,
        client_name: clientRequest.client_name,
        redirect_uris: clientRequest.redirect_uris,
        auth_method: clientResponse.token_endpoint_auth_method
      });

      // Return 201 Created with client information
      res.status(201).json(clientResponse);
    } catch (error) {
      logger.error('Registration endpoint error:', error);
      res.status(500).json(createRegistrationError(
        'server_error',
        'Internal server error'
      ));
    }
  };
}

/**
 * Client Configuration Endpoint
 * Allows reading client configuration
 */
export function createClientConfigEndpoint(_config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const clientId = req.params['client_id'];
      
      if (!clientId) {
        return res.status(400).json(createRegistrationError(
          'invalid_request',
          'Missing client_id parameter'
        ));
      }

      const client = registeredClients.get(clientId);
      if (!client) {
        return res.status(404).json(createRegistrationError(
          'invalid_client',
          'Client not found'
        ));
      }

      // Return client configuration (without secret for security)
      const clientConfig = {
        ...client,
        client_secret: undefined, // Never return the secret
        client_secret_expires_at: client.client_secret_expires_at,
      };

      res.json(clientConfig);
    } catch (error) {
      logger.error('Client config endpoint error:', error);
      res.status(500).json(createRegistrationError(
        'server_error',
        'Internal server error'
      ));
    }
  };
}

/**
 * Client Update Endpoint
 * Allows updating client configuration
 */
export function createClientUpdateEndpoint(_config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const clientId = req.params['client_id'];
      
      if (!clientId) {
        return res.status(400).json(createRegistrationError(
          'invalid_request',
          'Missing client_id parameter'
        ));
      }

      const existingClient = registeredClients.get(clientId);
      if (!existingClient) {
        return res.status(404).json(createRegistrationError(
          'invalid_client',
          'Client not found'
        ));
      }

      // Validate update request
      const validationResult = ClientRegistrationSchema.safeParse(req.body);
      if (!validationResult.success) {
        logger.error('Invalid client update request:', validationResult.error);
        return res.status(400).json(createRegistrationError(
          'invalid_client_metadata',
          'Invalid client metadata'
        ));
      }

      const updateRequest = validationResult.data;
      
      // Validate redirect URIs
      for (const uri of updateRequest.redirect_uris) {
        if (!validateRedirectUri(uri)) {
          logger.error('Invalid redirect URI in update:', uri);
          return res.status(400).json(createRegistrationError(
            'invalid_redirect_uri',
            `Invalid redirect URI: ${uri}`
          ));
        }
      }

      // Update client configuration
      const updatedClient: ClientRegistrationResponse = {
        ...existingClient,
        redirect_uris: updateRequest.redirect_uris,
        client_name: updateRequest.client_name,
        client_uri: updateRequest.client_uri,
        logo_uri: updateRequest.logo_uri,
        scope: updateRequest.scope || existingClient.scope,
        contacts: updateRequest.contacts,
        tos_uri: updateRequest.tos_uri,
        policy_uri: updateRequest.policy_uri,
        jwks_uri: updateRequest.jwks_uri,
        jwks: updateRequest.jwks,
        software_id: updateRequest.software_id,
        software_version: updateRequest.software_version,
        token_endpoint_auth_method: updateRequest.token_endpoint_auth_method || existingClient.token_endpoint_auth_method,
        grant_types: updateRequest.grant_types || existingClient.grant_types,
        response_types: updateRequest.response_types || existingClient.response_types,
      };

      // Store updated client
      registeredClients.set(clientId, updatedClient);

      logger.info('Client updated successfully', { 
        client_id: clientId,
        client_name: updateRequest.client_name 
      });

      // Return updated client configuration (without secret)
      const responseClient = {
        ...updatedClient,
        client_secret: undefined,
      };

      res.json(responseClient);
    } catch (error) {
      logger.error('Client update endpoint error:', error);
      res.status(500).json(createRegistrationError(
        'server_error',
        'Internal server error'
      ));
    }
  };
}

/**
 * Client Deletion Endpoint
 * Allows deleting client registration
 */
export function createClientDeleteEndpoint(_config: OAuthServerConfig) {
  return async (req: Request, res: Response): Promise<any> => {
    try {
      const clientId = req.params['client_id'];
      
      if (!clientId) {
        return res.status(400).json(createRegistrationError(
          'invalid_request',
          'Missing client_id parameter'
        ));
      }

      const client = registeredClients.get(clientId);
      if (!client) {
        return res.status(404).json(createRegistrationError(
          'invalid_client',
          'Client not found'
        ));
      }

      // Delete client registration
      registeredClients.delete(clientId);

      logger.info('Client deleted successfully', { client_id: clientId });

      // Return 204 No Content
      res.status(204).send();
    } catch (error) {
      logger.error('Client delete endpoint error:', error);
      res.status(500).json(createRegistrationError(
        'server_error',
        'Internal server error'
      ));
    }
  };
}

/**
 * Get registered client by ID
 */
export function getRegisteredClient(clientId: string): ClientRegistrationResponse | undefined {
  return registeredClients.get(clientId);
}

/**
 * Validate client credentials
 */
export function validateClientCredentials(
  clientId: string,
  clientSecret?: string
): boolean {
  const client = registeredClients.get(clientId);
  if (!client) {
    return false;
  }

  // Check if client secret is required
  if (client.token_endpoint_auth_method === 'none') {
    return true; // No secret required
  }

  // Check if secret is provided and matches
  if (!clientSecret || client.client_secret !== clientSecret) {
    return false;
  }

  // Check if secret is expired
  if (client.client_secret_expires_at && client.client_secret_expires_at < Date.now() / 1000) {
    return false;
  }

  return true;
}

/**
 * Validate redirect URI for client
 */
export function validateClientRedirectUri(clientId: string, redirectUri: string): boolean {
  const client = registeredClients.get(clientId);
  if (!client) {
    return false;
  }

  return client.redirect_uris.includes(redirectUri);
}

/**
 * Get all registered clients (for debugging)
 */
export function getAllRegisteredClients(): ClientRegistrationResponse[] {
  return Array.from(registeredClients.values()).map(client => ({
    ...client,
    client_secret: undefined, // Never expose secrets
  }));
}