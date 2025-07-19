import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { BookKnowledgeConfig, ToolResponse } from '../types';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { createLogger } from '../utils/logger';
import { handleThinkAs as handleThinkAsComprehensive, getThinkAsToolDescription } from './think-as';
import { checkBrainResponse } from '../utils/crocodile-thinking';

const logger = createLogger('SimpleTools');

interface OAuthToolOptions {
  supportsOAuth?: boolean;
  getOAuthContext?: (transport: any) => AuthInfo | undefined;
}

/**
 * Register all tools with the MCP server
 */
export function registerAllTools(server: Server, config: BookKnowledgeConfig, oauthOptions?: OAuthToolOptions): void {
  logger.info('Registering all tools with MCP server', { 
    oauthEnabled: oauthOptions?.supportsOAuth || false 
  });

  // Register list tools handler
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = [
      // Core tools
      {
        name: 'get_book_info',
        description: 'Returns information about the activated book',
        inputSchema: {
          type: 'object',
          properties: {},
          required: []
        }
      },
      {
        name: 'list_workflows',
        description: 'Lists all available workflows of the book',
        inputSchema: {
          type: 'object',
          properties: {},
          required: []
        }
      },
      // Thinking tools (if enabled)
      ...(config.tools?.['sequential_thinking']?.enabled ? [{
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
      }] : []),
      ...(config.tools?.['think_as']?.enabled ? [{
        name: 'think_as',
        description: getThinkAsToolDescription(),
        inputSchema: {
          type: 'object',
          properties: {
            step_number: { type: 'integer', minimum: 1, description: 'Current step number' },
            total_steps: { type: 'integer', minimum: 1, description: 'Estimated total steps needed' },
            next_step_needed: { type: 'boolean', description: 'Whether another step is needed' },
            step_type: {
              type: 'string',
              enum: ['analyze_problem', 'identify_role', 'create_prompt', 'solve_as_role', 'validate_analysis', 'get_artefact'],
              description: 'Type of step in the think-as process'
            },
            content: { type: 'string', description: 'The main content for this step' },
            role_identified: { type: 'string', description: 'The role/expert identified for this problem' },
            role_prompt: { type: 'string', description: 'The detailed prompt for the identified role' },
            problem_analysis: { type: 'string', description: 'Analysis of the problem' },
            solution: { type: 'string', description: 'Final solution from the role\'s perspective' },
            new_perspective_relevant: { type: 'boolean', description: 'Whether another expert perspective would be valuable' },
            is_revision: { type: 'boolean', description: 'Whether this revises previous step' },
            revises_step: { type: 'integer', minimum: 1, description: 'Which step is being reconsidered' },
            branch_from_step: { type: 'integer', minimum: 1, description: 'Branching point' },
            branch_id: { type: 'string', description: 'Branch identifier' }
          },
          required: ['step_number', 'total_steps', 'next_step_needed', 'step_type', 'content']
        }
      }] : []),
      // Crocodile brain response tool (if enabled)
      ...(config.tools?.['check_brain_response']?.enabled ? [{
        name: 'check_brain_response',
        description: 'Analyzes how the primitive \'crocodile brain\' will respond to text/communication. Predicts whether messages will be allowed to PASS, be SIMPLIFIED, or be BLOCKED entirely.',
        inputSchema: {
          type: 'object',
          properties: {
            text: { 
              type: 'string', 
              description: 'The text or conversation to analyze for crocodile brain triggers' 
            },
            audience: { 
              type: 'string', 
              description: 'Target audience description (optional)' 
            },
            intent: { 
              type: 'string', 
              enum: ['sales', 'teaching', 'problem_solving', 'informational', 'other'],
              description: 'Intent of the communication (optional)' 
            },
            relationship: { 
              type: 'string', 
              enum: ['new', 'existing', 'trusted'],
              description: 'Relationship level with audience (optional)' 
            },
            analysis_depth: { 
              type: 'string', 
              enum: ['quick', 'standard', 'comprehensive'],
              description: 'Level of analysis detail' 
            }
          },
          required: ['text']
        }
      }] : []),
      // Dynamic workflow tools
      ...config.workflows.map(workflow => ({
        name: workflow.name.toLowerCase().replace(/\s+/g, '_'),
        description: workflow.description,
        inputSchema: {
          type: 'object',
          properties: {},
          required: []
        }
      }))
    ];

    logger.debug(`Returning ${tools.length} tools`);
    return { tools };
  });

  // Register call tool handler
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, arguments: args } = request.params;
    
    // Get OAuth context if available
    const oauthContext = oauthOptions?.getOAuthContext?.(extra);
    
    logger.debug(`Tool called: ${name}`, { 
      hasOAuth: !!oauthContext,
      user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
    });

    try {
      switch (name) {
        case 'get_book_info':
          return await handleGetBookInfo(config, oauthContext);
        case 'list_workflows':
          return await handleListWorkflows(config, oauthContext);
        case 'sequential_thinking':
          return await handleSequentialThinking(args, oauthContext);
        case 'think_as':
          return await handleThinkAsComprehensive(args);
        case 'check_brain_response':
          return await handleCheckBrainResponse(args, oauthContext);
        default:
          // Check if it's a workflow tool
          const workflow = config.workflows.find(w => 
            w.name.toLowerCase().replace(/\s+/g, '_') === name
          );
          if (workflow) {
            return await handleWorkflowExecution(config, workflow, oauthContext);
          }
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      logger.error(`Error in tool ${name}:`, error);
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
            message: `Failed to execute tool: ${name}`
          }, null, 2)
        }]
      };
    }
  });
}

// Tool handlers
async function handleGetBookInfo(config: BookKnowledgeConfig, oauthContext?: AuthInfo) {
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

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}

async function handleListWorkflows(config: BookKnowledgeConfig, oauthContext?: AuthInfo) {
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

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}


async function handleSequentialThinking(args: any, _oauthContext?: AuthInfo) {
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

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}


async function handleWorkflowExecution(config: BookKnowledgeConfig, workflow: any, oauthContext?: AuthInfo) {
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

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(response, null, 2)
    }]
  };
}

/**
 * Handle crocodile brain response analysis
 */
async function handleCheckBrainResponse(args: any, oauthContext?: AuthInfo) {
  try {
    logger.debug('Executing crocodile brain response analysis', {
      hasText: !!args.text,
      textLength: args.text?.length || 0,
      hasOAuth: !!oauthContext,
      user: oauthContext?.extra?.['sub'] || oauthContext?.clientId || 'anonymous'
    });

    // Validate required parameters
    if (!args.text || typeof args.text !== 'string') {
      throw new Error('Text parameter is required and must be a string');
    }

    // Call the crocodile thinking analysis
    const analysisResult = await checkBrainResponse(
      args.text,
      args.audience,
      args.intent,
      args.relationship,
      args.analysis_depth || 'standard'
    );

    const response: ToolResponse = {
      success: true,
      data: {
        analysis: analysisResult,
        ...(oauthContext && {
          user_context: {
            authenticated: true,
            user_id: oauthContext.extra?.['sub'] || oauthContext.clientId,
            clientId: oauthContext.clientId,
            scopes: oauthContext.scopes,
          }
        })
      },
      message: `Crocodile brain analysis completed. Response: ${analysisResult.overall_response} (${analysisResult.confidence}% confidence)${oauthContext ? ` for user ${oauthContext.extra?.['email'] || oauthContext.extra?.['sub'] || oauthContext.clientId}` : ''}`
    };

    logger.debug('Crocodile brain analysis completed successfully', {
      overall_response: analysisResult.overall_response,
      confidence: analysisResult.confidence,
      trigger_counts: {
        positive: analysisResult.triggers.positive.length,
        negative: analysisResult.triggers.negative.length,
        simplification: analysisResult.triggers.simplification.length
      }
    });

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(response, null, 2)
      }]
    };

  } catch (error) {
    logger.error('Crocodile brain analysis failed:', error);
    
    const errorResponse: ToolResponse = {
      success: false,
      data: {},
      message: `Crocodile brain analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    };

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(errorResponse, null, 2)
      }]
    };
  }
}