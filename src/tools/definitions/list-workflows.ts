import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { BookKnowledgeConfig, ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

const logger = createLogger('ListWorkflows');

/**
 * Handle list_workflows tool execution
 * Lists all available workflows of the book
 */
export async function handleListWorkflows(
  config: BookKnowledgeConfig, 
  oauthContext?: AuthInfo
): Promise<{
  content: Array<{
    type: 'text';
    text: string;
  }>;
}> {
  logger.debug('Executing list_workflows tool', {
    hasOAuth: !!oauthContext,
    user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
  });

  const workflows = config.workflows.map(workflow => ({
    name: workflow.name,
    description: workflow.description,
    tool_name: workflow.name.toLowerCase().replace(/\s+/g, '_'),
    prompt_length: workflow.prompt.length
  }));

  const response: ToolResponse = {
    success: true,
    data: { 
      workflows, 
      count: workflows.length,
      ...(oauthContext && {
        user_context: {
          authenticated: true,
          user_id: oauthContext.extra?.['sub'] || oauthContext.clientId,
          clientId: oauthContext.clientId,
          scopes: oauthContext.scopes,
        }
      })
    },
    message: `Found ${workflows.length} workflows${oauthContext ? ` for user ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId}` : ''}`
  };

  logger.info('Workflows listed successfully', {
    count: workflows.length,
    workflowNames: workflows.map(w => w.name)
  });

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}

/**
 * Get the tool definition for list_workflows
 */
export function getListWorkflowsToolDefinition() {
  return {
    name: 'list_workflows',
    description: 'Lists all available workflows of the book',
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  };
}