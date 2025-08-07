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
 * Mapping of tool names to their required scopes
 */
const TOOL_SCOPE_REQUIREMENTS: Record<string, string> = {
  'get_book_info': SCOPES.ACCESS,  // Only requires mcp:access
  'list_workflows': SCOPES.TOOLS,
  'sequential_thinking': SCOPES.TOOLS,
  'think_as': SCOPES.TOOLS,
  'check_brain_response': SCOPES.TOOLS,
  // Workflow tools are added dynamically and all require SCOPES.TOOLS
};

/**
 * Helper function to filter tools based on user's OAuth scopes
 */
function filterToolsByScopes(tools: any[], authInfo?: AuthInfo): any[] {
  if (!authInfo || !authInfo.scopes) {
    // If no auth info, return all tools (for backward compatibility)
    return tools;
  }

  const userScopes = authInfo.scopes;
  
  return tools.filter(tool => {
    const requiredScope = TOOL_SCOPE_REQUIREMENTS[tool.name];
    
    // If no scope requirement is defined, default to requiring SCOPES.TOOLS
    if (!requiredScope) {
      // For workflow tools (not in our static mapping), require SCOPES.TOOLS
      return userScopes.includes(SCOPES.TOOLS);
    }
    
    // Check if user has the required scope
    return userScopes.includes(requiredScope);
  });
}

/**
 * Register all tools with the MCP server
 */
export function registerAllTools(server: Server, config: BookKnowledgeConfig, oauthOptions?: OAuthToolOptions): void {
  logger.info('Registering all tools with MCP server', { 
    oauthEnabled: oauthOptions?.supportsOAuth || false 
  });

  // Register list tools handler
  server.setRequestHandler(ListToolsRequestSchema, async (_request, extra) => {
    logger.info('🛠️ ListToolsRequestSchema handler called', {
      hasExtra: !!extra,
      extraKeys: extra ? Object.keys(extra) : [],
      authInfoPresent: !!(extra?.authInfo)
    });

    // Get OAuth context if available
    const oauthContext = oauthOptions?.getOAuthContext?.(extra);
    
    logger.info('📋 OAuth context retrieved', {
      hasOAuthContext: !!oauthContext,
      hasScopes: !!(oauthContext?.scopes),
      scopes: oauthContext?.scopes || [],
      clientId: oauthContext?.clientId
    });
    
    // Build the full list of available tools based on configuration
    const allTools = [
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

    // Filter tools based on user's OAuth scopes
    const tools = filterToolsByScopes(allTools, oauthContext);

    logger.info('✅ Returning filtered tools', {
      originalCount: allTools.length,
      filteredCount: tools.length,
      filteredTools: tools.map(t => t.name),
      hasOAuth: !!oauthContext,
      scopes: oauthContext?.scopes || []
    });
    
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