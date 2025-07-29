import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { BookKnowledgeConfig, ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

const logger = createLogger('WorkflowExecution');

interface Workflow {
  name: string;
  description: string;
  prompt: string;
}

/**
 * Handle workflow execution
 * Executes a specific workflow with the book's methodology
 */
export async function handleWorkflowExecution(
  config: BookKnowledgeConfig, 
  workflow: Workflow, 
  oauthContext?: AuthInfo
): Promise<{
  content: Array<{
    type: 'text';
    text: string;
  }>;
}> {
  logger.debug('Executing workflow', {
    workflowName: workflow.name,
    hasOAuth: !!oauthContext,
    user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
  });

  // Build context
  const context = [
    `BOOK: ${config.book.title} by ${config.book.author}`,
    `DOMAIN: ${config.book.domain}`,
    config.custom_instructions ? `\nSPECIFIC INSTRUCTIONS:\n${config.custom_instructions}` : '',
    oauthContext ? `\nUSER CONTEXT: Authenticated user ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId}` : ''
  ].join('\n');

  // Build final prompt
  const finalPrompt = `${context}

WORKFLOW TO APPLY: ${workflow.name}
${workflow.description}

${workflow.prompt}

Strictly apply the book's methodology using the information provided.`;

  const response: ToolResponse = {
    success: true,
    data: {
      workflow_name: workflow.name,
      workflow_description: workflow.description,
      context,
      final_prompt: finalPrompt,
      ...(oauthContext && {
        user_context: {
          authenticated: true,
          user_id: oauthContext.extra?.['sub'] || oauthContext.clientId,
          clientId: oauthContext.clientId,
          scopes: oauthContext.scopes,
        }
      })
    },
    message: `Workflow '${workflow.name}' executed successfully${oauthContext ? ` by user ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId}` : ''}`
  };

  logger.info('Workflow executed successfully', {
    workflowName: workflow.name,
    contextLength: context.length,
    promptLength: finalPrompt.length
  });

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}

/**
 * Get dynamic workflow tool definitions
 */
export function getWorkflowToolDefinitions(config: BookKnowledgeConfig) {
  return config.workflows.map(workflow => ({
    name: workflow.name.toLowerCase().replace(/\s+/g, '_'),
    description: workflow.description,
    inputSchema: {
      type: 'object',
      properties: {},
      required: []
    }
  }));
}