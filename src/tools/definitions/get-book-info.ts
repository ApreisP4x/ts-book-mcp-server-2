import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { BookKnowledgeConfig, ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

const logger = createLogger('GetBookInfo');

/**
 * Handle get_book_info tool execution
 * Returns information about the activated book
 */
export async function handleGetBookInfo(
  config: BookKnowledgeConfig, 
  oauthContext?: AuthInfo
): Promise<{
  content: Array<{
    type: 'text';
    text: string;
  }>;
}> {
  logger.debug('Executing get_book_info tool', {
    hasOAuth: !!oauthContext,
    user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
  });

  const response: ToolResponse = {
    success: true,
    data: {
      title: config.book.title,
      author: config.book.author,
      domain: config.book.domain,
      description: config.book.description,
      version: config.book.version,
      available_workflows: config.workflows.map(w => w.name),
      enabled_tools: Object.entries(config.tools || {})
        .filter(([_, toolConfig]) => toolConfig.enabled)
        .map(([toolName, _]) => toolName),
      workflow_count: config.workflows.length,
      // Include user context if OAuth is enabled
      ...(oauthContext && {
        user_context: {
          authenticated: true,
          user_id: oauthContext.extra?.['sub'] || oauthContext.clientId,
          clientId: oauthContext.clientId,
          scopes: oauthContext.scopes,
        }
      })
    },
    message: `Book information for: ${config.book.title}${oauthContext ? ` (accessed by ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId})` : ''}`
  };

  logger.info('Book info retrieved successfully', {
    title: config.book.title,
    workflowCount: config.workflows.length,
    enabledTools: response.data.enabled_tools
  });

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}

/**
 * Get the tool definition for get_book_info
 */
export function getBookInfoToolDefinition() {
  return {
    name: 'get_book_info',
    description: 'Returns information about the activated book',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  };
}