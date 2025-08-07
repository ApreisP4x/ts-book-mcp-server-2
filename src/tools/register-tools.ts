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
  logger.info('🔍 Filtering tools by scopes', {
    toolCount: tools.length,
    toolNames: tools.map(t => t.name),
    hasAuthInfo: !!authInfo,
    userScopes: authInfo?.scopes || []
  });

  if (!authInfo || !authInfo.scopes) {
    logger.info('⚠️  No auth info, returning all tools for backward compatibility');
    return tools;
  }

  const userScopes = authInfo.scopes;
  logger.info('📋 Scope constants', {
    SCOPES_ACCESS: SCOPES.ACCESS,
    SCOPES_TOOLS: SCOPES.TOOLS
  });
  
  const filteredTools = tools.filter(tool => {
    const requiredScope = TOOL_SCOPE_REQUIREMENTS[tool.name];
    
    logger.debug(`🔧 Checking tool: ${tool.name}`, {
      requiredScope,
      userScopes,
      hasRequiredScope: requiredScope ? userScopes.includes(requiredScope) : 'not_mapped'
    });
    
    // If no scope requirement is defined, default to requiring SCOPES.TOOLS
    if (!requiredScope) {
      // For workflow tools (not in our static mapping), require SCOPES.TOOLS
      const hasToolsScope = userScopes.includes(SCOPES.TOOLS);
      logger.debug(`🔄 Tool ${tool.name} not in mapping, checking for SCOPES.TOOLS (${SCOPES.TOOLS})`, {
        hasToolsScope
      });
      return hasToolsScope;
    }
    
    // Check if user has the required scope
    const hasScope = userScopes.includes(requiredScope);
    logger.debug(`✅ Tool ${tool.name} requires ${requiredScope}`, {
      hasScope
    });
    return hasScope;
  });

  logger.info('🎯 Final filtered tools', {
    originalCount: tools.length,
    filteredCount: filteredTools.length,
    filteredToolNames: filteredTools.map(t => t.name)
  });

  return filteredTools;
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

    logger.info('🛠️  Generated tools before filtering', {
      totalCount: allTools.length,
      coreTools: ['get_book_info', 'list_workflows'],
      thinkingToolsEnabled: {
        sequential_thinking: !!config.tools?.['sequential_thinking']?.enabled,
        think_as: !!config.tools?.['think_as']?.enabled
      },
      analysisToolsEnabled: {
        check_brain_response: !!config.tools?.['check_brain_response']?.enabled
      },
      workflowToolsCount: getWorkflowToolDefinitions(config).length,
      allToolNames: allTools.map(t => t.name)
    });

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