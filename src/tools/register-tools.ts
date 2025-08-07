import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { BookKnowledgeConfig } from '../types';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { createLogger } from '../utils/logger';
import { requireScope, SCOPES } from '../auth/scope-validator';

// Import all tool handlers
import { handleGetBookInfo, getBookInfoToolDefinition } from './definitions/get-book-info';
import { handleListWorkflows, getListWorkflowsToolDefinition } from './definitions/list-workflows';
import { handleSequentialThinking, getSequentialThinkingToolDefinition } from './definitions/sequential-thinking';
import { handleThinkAs as handleThinkAsComprehensive, getThinkAsToolDefinition } from './definitions/think-as';
import { handleCheckBrainResponse, getCheckBrainResponseToolDefinition } from './definitions/check-brain-response';
import { handleWorkflowExecution, getWorkflowToolDefinitions } from './definitions/workflow-execution';

const logger = createLogger('RegisterTools');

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
      getBookInfoToolDefinition(),
      getListWorkflowsToolDefinition(),
      
      // Thinking tools (if enabled)
      ...(config.tools?.['sequential_thinking']?.enabled ? [getSequentialThinkingToolDefinition()] : []),
      ...(config.tools?.['think_as']?.enabled ? [getThinkAsToolDefinition()] : []),
      
      // Analysis tools (if enabled)
      ...(config.tools?.['check_brain_response']?.enabled ? [getCheckBrainResponseToolDefinition()] : []),
      
      // Dynamic workflow tools
      ...getWorkflowToolDefinitions(config)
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
          // Only requires mcp:access scope
          requireScope(oauthContext, SCOPES.ACCESS, name);
          return await handleGetBookInfo(config, oauthContext);
          
        case 'list_workflows':
          // Requires mcp:tools scope
          requireScope(oauthContext, SCOPES.TOOLS, name);
          return await handleListWorkflows(config, oauthContext);
          
        case 'sequential_thinking':
          // Requires mcp:tools scope
          requireScope(oauthContext, SCOPES.TOOLS, name);
          return await handleSequentialThinking(args, oauthContext);
          
        case 'think_as':
          // Requires mcp:tools scope
          requireScope(oauthContext, SCOPES.TOOLS, name);
          return await handleThinkAsComprehensive(args);
          
        case 'check_brain_response':
          // Requires mcp:tools scope
          requireScope(oauthContext, SCOPES.TOOLS, name);
          return await handleCheckBrainResponse(args, oauthContext);
          
        default:
          // Check if it's a workflow tool
          const workflow = config.workflows.find(w => 
            w.name.toLowerCase().replace(/\s+/g, '_') === name
          );
          if (workflow) {
            // Workflow tools require mcp:tools scope
            requireScope(oauthContext, SCOPES.TOOLS, name);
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