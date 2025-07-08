import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ThinkAsSchema, ThinkAsParams, ToolResponse } from '../types';
import { createLogger } from '../utils/logger';

const logger = createLogger('ThinkAs');

/**
 * Validation result structure
 */
interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Extended think-as response data
 */
interface ThinkAsResponseData {
  step_number: number;
  total_steps: number;
  next_step_needed: boolean;
  step_type: string;
  content: string;
  role_identified?: string;
  role_prompt?: string;
  problem_analysis?: string;
  solution?: string;
  new_perspective_relevant?: boolean;
  validation: ValidationResult;
  next_step_guidance: string;
  status: string;
}

/**
 * Setup the think-as tool with the MCP server
 */
export function setupThinkAsTool(_server: Server): void {
  logger.info('Setting up comprehensive think-as tool');
  
  // Note: Tool registration is handled in simple-tools.ts
  // This function provides the handler logic
}

/**
 * Handle think-as tool execution with comprehensive validation and guidance
 */
export async function handleThinkAs(args: any): Promise<any> {
  try {
    logger.debug('Executing comprehensive think-as tool');
    
    // Validate input parameters using Zod schema
    const params = ThinkAsSchema.parse(args);
    
    // Ensure total_steps >= step_number
    const adjustedParams: ThinkAsParams = {
      ...params,
      total_steps: Math.max(params.total_steps, params.step_number)
    };
    
    logger.debug(`Processing step ${adjustedParams.step_number}/${adjustedParams.total_steps}: ${adjustedParams.step_type}`);
    
    // Validate step progression with comprehensive logic
    const validation = validateStepProgression(adjustedParams);
    
    // Generate guidance for the NEXT step
    const nextStepGuidance = getNextStepGuidance(adjustedParams);
    
    // Build comprehensive response data
    const responseData: ThinkAsResponseData = {
      step_number: adjustedParams.step_number,
      total_steps: adjustedParams.total_steps,
      next_step_needed: adjustedParams.next_step_needed,
      step_type: adjustedParams.step_type,
      content: adjustedParams.content,
      validation,
      next_step_guidance: nextStepGuidance,
      status: 'success'
    };
    
    // Add optional fields if present
    if (adjustedParams.role_identified !== undefined) {
      responseData.role_identified = adjustedParams.role_identified;
    }
    if (adjustedParams.role_prompt !== undefined) {
      responseData.role_prompt = adjustedParams.role_prompt;
    }
    if (adjustedParams.problem_analysis !== undefined) {
      responseData.problem_analysis = adjustedParams.problem_analysis;
    }
    if (adjustedParams.solution !== undefined) {
      responseData.solution = adjustedParams.solution;
    }
    if (adjustedParams.new_perspective_relevant !== undefined) {
      responseData.new_perspective_relevant = adjustedParams.new_perspective_relevant;
    }
    
    const response: ToolResponse = {
      success: true,
      data: responseData,
      message: `Processed step ${adjustedParams.step_number}/${adjustedParams.total_steps}: ${adjustedParams.step_type}`
    };
    
    logger.debug('Think-as tool completed successfully');
    
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(response, null, 2)
      }]
    };
    
  } catch (error) {
    logger.error('Error in think-as tool:', error);
    
    const errorResponse: ToolResponse = {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Think-as tool failed'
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
 * Validate that the step follows the correct think-as progression
 * Ported from Python _validate_step_progression()
 */
function validateStepProgression(stepData: ThinkAsParams): ValidationResult {
  const validation: ValidationResult = {
    valid: true,
    errors: [],
    warnings: []
  };
  
  const stepType = stepData.step_type;
  const content = stepData.content.toLowerCase();
  
  switch (stepType) {
    case 'analyze_problem':
      // Check content length
      if (stepData.content.split(' ').length < 10) {
        validation.warnings.push('Problem analysis seems too brief - consider more depth');
      }
      // Check for problem identification
      if (!content.includes('problem') && !content.includes('challenge')) {
        validation.warnings.push('Analysis should clearly identify the problem/challenge');
      }
      break;
      
    case 'identify_role':
      // Check required field
      if (!stepData.role_identified) {
        validation.errors.push('Role identification step must specify role_identified field');
        validation.valid = false;
      }
      // Check for expertise justification
      if (!content.includes('expert') && !content.includes('specialist')) {
        validation.warnings.push('Consider why this specific role is the best choice');
      }
      break;
      
    case 'create_prompt':
      // Check required field
      if (!stepData.role_prompt) {
        validation.errors.push('Prompt creation step must specify role_prompt field');
        validation.valid = false;
      }
      // Check prompt length
      if (stepData.role_prompt && stepData.role_prompt.split(' ').length < 20) {
        validation.warnings.push('Role prompt seems too brief - add more context and expertise details');
      }
      // Check prompt format
      if (stepData.role_prompt && !stepData.role_prompt.toLowerCase().includes('you are')) {
        validation.warnings.push('Role prompt should start with "You are..." for clarity');
      }
      break;
      
    case 'solve_as_role':
      // Check required field
      if (!stepData.solution) {
        validation.errors.push('Solution step must specify solution field');
        validation.valid = false;
      }
      // Check role perspective reference
      if (stepData.role_identified && !content.includes(stepData.role_identified.toLowerCase())) {
        validation.warnings.push('Solution should reference the role\'s perspective/expertise');
      }
      break;
      
    case 'validate_analysis':
      // Check required field
      if (stepData.new_perspective_relevant === undefined) {
        validation.errors.push('Validation step must specify new_perspective_relevant field');
        validation.valid = false;
      }
      break;
  }
  
  return validation;
}

/**
 * Provide guidance for the NEXT step based on the current step
 * Ported from Python _get_next_step_guidance()
 */
function getNextStepGuidance(stepData: ThinkAsParams): string {
  switch (stepData.step_type) {
    case 'analyze_problem':
      return `Next: IDENTIFY_ROLE
Choose the most relevant expert or perspective:
- What specific expertise does this problem require?
- Who would naturally excel at this type of challenge?
- Consider both obvious and creative role choices (financial advisor, child, chef, therapist, etc.)
- Think about unique perspectives that might provide insights`;
      
    case 'identify_role':
      return `Next: CREATE_PROMPT
Craft a detailed role prompt that includes:
- 'You are [specific role/title with experience level]...'
- Years of experience and specializations
- Key knowledge areas and skills relevant to this problem
- Relevant context about the situation
- The mindset and approach this role would naturally take
- Specific expertise that makes them perfect for this challenge`;
      
    case 'create_prompt':
      return `Next: SOLVE_AS_ROLE
Apply the role's expertise to solve the problem:
- Think exactly as this expert would think
- Use the role's specific knowledge, methods, and terminology
- Consider the role's typical concerns and priorities
- Provide actionable, practical advice from this perspective
- Reference the role's experience and expertise in the solution`;
      
    case 'solve_as_role':
      return `Next: VALIDATE_ANALYSIS
Evaluate if the current analysis is sufficient or needs additional perspectives:
- For COMPLEX problems (strategic decisions, life changes, multi-stakeholder issues): Consider adding another expert perspective
- For SIMPLE problems (basic tasks, clear-cut decisions, technical fixes): One expert analysis is usually sufficient

Examples needing MULTIPLE perspectives:
- Career change decisions (financial advisor + psychologist + industry expert)
- Business strategy (market analyst + operations expert + customer experience specialist)
- Health issues (doctor + nutritionist + mental health counselor)
- Parenting challenges (child psychologist + experienced parent + educator)

Examples needing SINGLE perspective:
- Cooking a specific dish (chef)
- Basic financial budgeting (financial advisor)
- Simple technical problem (software engineer)
- Exercise routine for beginners (fitness trainer)

Set new_perspective_relevant=true to add another expert, or false to proceed with synthesis.`;
      
    case 'validate_analysis':
      if (stepData.new_perspective_relevant) {
        return `LOOP BACK to: IDENTIFY_ROLE
Now identify a DIFFERENT expert who would bring a complementary perspective:
- Choose a role that would see the problem from a different angle
- Consider experts from different domains or with different priorities
- Avoid choosing similar roles (don't pick two types of doctors)
- Think about who might challenge or complement the first expert's analysis`;
      } else {
        return `Analysis complete! Since the user does not have access to your successive thinking steps:
Present the expert analysis in a clear, pedagogical format:
- You need to restitute maximum information of the expert's analysis
- Start with a clear and structured summary of the problem
- Present the expert's perspective(s) in an accessible but thorough and exhaustive way
- Use encouraging, supportive tone
- Structure the response clearly with headers/sections
- Keywords must be in bold
- Use the role's specific knowledge, methods, and terminology
- Include actionable next steps
- Be exhaustive in your analysis
- If multiple experts were consulted, show how their perspectives complement each other`;
      }
      
    default:
      return 'Continue with the next step in the think-as process.';
  }
}

/**
 * Get comprehensive tool description and guidelines
 */
export function getThinkAsToolDescription(): string {
  return `Think As Tool - Adopt the perspective of the most relevant expert for any problem.

Six-step process:
1. ANALYZE_PROBLEM: Break down and understand the core problem
   - What exactly needs to be solved?
   - What are the constraints and requirements?
   - What domain knowledge might be needed?
   - What are the success criteria?

2. IDENTIFY_ROLE: Determine the best expert/role to solve this problem
3. CREATE_PROMPT: Craft a detailed role prompt with expertise and context
4. SOLVE_AS_ROLE: Apply the role's perspective to solve the problem
5. VALIDATE_ANALYSIS: Evaluate if the analysis is complete or needs additional perspectives

This tool helps you get expert-level advice by:
- Identifying the most relevant expertise needed
- Creating detailed role personas with specific knowledge
- Applying domain-specific thinking patterns
- Cross-referencing multiple expert perspectives when needed
- Providing solutions from expert perspectives in an accessible format

Examples of roles: Financial advisor, 5-year-old child, Master chef, 
Software architect, Therapist, Military strategist, Artist, etc.

This tool can be used with other tools like sequential thinking to get the best possible answer but the workflow must be always conducted until the validate_analysis step.`;
}