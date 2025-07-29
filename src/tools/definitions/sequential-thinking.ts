import { z } from 'zod';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

const logger = createLogger('SequentialThinking');

/**
 * Handle sequential_thinking tool execution
 * A detailed tool for dynamic and reflective problem-solving through thoughts
 */
export async function handleSequentialThinking(
  args: any, 
  _oauthContext?: AuthInfo
): Promise<{
  content: Array<{
    type: 'text';
    text: string;
  }>;
}> {
  logger.debug('Executing sequential_thinking tool', {
    thoughtNumber: args.thought_number,
    totalThoughts: args.total_thoughts,
    isRevision: args.is_revision
  });

  const schema = z.object({
    thought: z.string(),
    thought_number: z.number().min(1),
    total_thoughts: z.number().min(1),
    next_thought_needed: z.boolean(),
    is_revision: z.boolean().optional(),
    revises_thought: z.number().min(1).optional(),
    branch_from_thought: z.number().min(1).optional(),
    branch_id: z.string().optional(),
    needs_more_thoughts: z.boolean().optional()
  });

  try {
    const params = schema.parse(args);
    const adjustedParams = {
      ...params,
      total_thoughts: Math.max(params.total_thoughts, params.thought_number)
    };

    const response: ToolResponse = {
      success: true,
      data: {
        thought_number: adjustedParams.thought_number,
        total_thoughts: adjustedParams.total_thoughts,
        next_thought_needed: adjustedParams.next_thought_needed,
        status: 'success'
      },
      message: `Processed thought ${adjustedParams.thought_number}/${adjustedParams.total_thoughts}`
    };

    logger.info('Sequential thinking step processed', {
      thoughtNumber: adjustedParams.thought_number,
      totalThoughts: adjustedParams.total_thoughts,
      nextNeeded: adjustedParams.next_thought_needed,
      isRevision: adjustedParams.is_revision,
      revisesThought: adjustedParams.revises_thought
    });

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(response, null, 2)
      }]
    };
  } catch (error) {
    logger.error('Sequential thinking validation failed:', error);
    
    const errorResponse: ToolResponse = {
      success: false,
      data: {},
      message: `Sequential thinking failed: ${error instanceof Error ? error.message : 'Invalid parameters'}`
    };

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(errorResponse, null, 2)
      }]
    };
  }
}

/**
 * Get the tool definition for sequential_thinking
 */
export function getSequentialThinkingToolDefinition() {
  return {
    name: 'sequential_thinking',
    description: 'A detailed tool for dynamic and reflective problem-solving through thoughts',
    inputSchema: {
      type: 'object',
      properties: {
        thought: { type: 'string', description: 'Your current thinking step' },
        thought_number: { type: 'integer', minimum: 1, description: 'Current thought number' },
        total_thoughts: { type: 'integer', minimum: 1, description: 'Estimated total thoughts needed' },
        next_thought_needed: { type: 'boolean', description: 'Whether another thought step is needed' },
        is_revision: { type: 'boolean', description: 'Whether this revises previous thinking' },
        revises_thought: { type: 'integer', minimum: 1, description: 'Which thought is being reconsidered' },
        branch_from_thought: { type: 'integer', minimum: 1, description: 'Branching point thought number' },
        branch_id: { type: 'string', description: 'Branch identifier' },
        needs_more_thoughts: { type: 'boolean', description: 'If more thoughts are needed' }
      },
      required: ['thought', 'thought_number', 'total_thoughts', 'next_thought_needed']
    }
  };
}