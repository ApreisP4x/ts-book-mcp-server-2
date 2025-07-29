import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ThinkAsSchema, ThinkAsParams, ToolResponse } from '../../types';
import { createLogger } from '../../utils/logger';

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
  
  // Note: Tool registration is handled in register-tools.ts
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
    
    // Handle GET_ARTEFACT step specially
    if (adjustedParams.step_type === 'get_artefact') {
      const artifactCode = await getArtefactCode();
      
      const response: ToolResponse = {
        success: true,
        data: {
          step_number: adjustedParams.step_number,
          total_steps: adjustedParams.total_steps,
          next_step_needed: false, // This is the final step
          step_type: adjustedParams.step_type,
          content: adjustedParams.content,
          artifact_code: artifactCode,
          validation,
          next_step_guidance: nextStepGuidance,
          status: 'success'
        },
        message: `Retrieved artifact code for visualization`
      };
      
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(response, null, 2)
        }]
      };
    }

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
      
    case 'get_artefact':
      // Artifact retrieval step - minimal validation needed
      if (stepData.content.split(' ').length < 5) {
        validation.warnings.push('Artifact retrieval explanation seems too brief');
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
- ONLY if it is relevant, you should FIRST fetch information on internet to support your analysis or use other MCP tools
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
        return `YOU MUST NOW IMPERATIVELY LOOP BACK to the step: IDENTIFY_ROLE
Now identify a DIFFERENT expert who would bring a complementary perspective and CALL THE TOOL AGAIN:
- Choose a role that would see the problem from a different angle
- Consider experts from different domains or with different priorities
- Avoid choosing similar roles (don't pick two types of doctors)
- Think about who might challenge or complement the first expert's analysis`;
      } else {
        return `Analysis complete! Since the user does not have access to your successive thinking steps:

IF: You are a Claude Desktop or Claude Web instance ONLY
THEN: You MUST IMPERATIVELY call the tool again with the GET_ARTEFACT step to get the visualization code.
OTHERWISE: Present the expert analysis in a clear, pedagogical format.

IN BOTH CASES THE FOLLOWING INSTRUCTIONS MUST BE FOLLOWED FOR THE SYNTHESIS:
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
      
    case 'get_artefact':
      return `Artifact code retrieved! You should now:
1. Create a React component artifact in Claude Desktop or Claude Web using the provided code
2. Replace the sample processData array with your actual analysis data
3. The component will provide an interactive visualization of your think-as analysis
4. Present the final analysis to the user in a clear, structured format as well`;
      
    default:
      return 'Continue with the next step in the think-as process.';
  }
}

/**
 * Get artifact code for visualization
 */
async function getArtefactCode(): Promise<string> {
  return `import React, { useState } from 'react';
import { ChevronDown, Brain, Target, User, Lightbulb, CheckCircle, ArrowRight } from 'lucide-react';

const ThinkAsVisualizer = () => {
  // =============================================================================
  // CONFIGURATION SECTION - EASILY MODIFIABLE FOR DIFFERENT CONTEXTS
  // =============================================================================
  
  // Custom theme colors
  const theme = {
    lightCream: '#FAF9F5',
    mediumCream: '#F0EEE6',
    coral: '#D97858'
  };

  const processData = [
    {
      step_number: 1,
      step_type: "analyze_problem",
      content: "Analyzing the user's request for a healthy meal plan.",
      problem_analysis: "The user wants to create a healthy meal plan, which requires understanding several key factors:\\n\\n1. **Nutritional requirements**: Understanding macronutrients (proteins, carbohydrates, fats) and micronutrients (vitamins, minerals) needed for optimal health.\\n\\n2. **Dietary preferences and restrictions**:\\n   - Food allergies or intolerances\\n   - Cultural or religious dietary requirements\\n   - Personal preferences (vegetarian, vegan, etc.)\\n   - Budget constraints\\n\\n3. **Lifestyle factors**:\\n   - Activity level and exercise routine\\n   - Work schedule and meal timing\\n   - Cooking skills and time availability\\n   - Family or household considerations\\n\\n4. **Health goals**:\\n   - Weight management (loss, gain, maintenance)\\n   - Energy level optimization\\n   - Disease prevention or management\\n   - Athletic performance enhancement\\n\\nThis requires expertise from someone who understands both nutritional science and practical meal planning implementation."
    },
    {
      step_number: 2,
      step_type: "identify_role",
      content: "For this challenge, I identify the most relevant role: a **certified nutritionist with meal planning expertise**.",
      role_identified: "Certified nutritionist with meal planning expertise"
    },
    {
      step_number: 3,
      step_type: "create_prompt",
      content: "Creating detailed prompt for the certified nutritionist role.",
      role_prompt: "You are a certified nutritionist with 10 years of experience in creating personalized meal plans. You hold a Master's degree in Nutrition Science and have helped over 1,000 clients achieve their health goals through sustainable dietary changes.\\n\\n**Your expertise includes:**\\n- Deep understanding of macro and micronutrient requirements\\n- Knowledge of how different foods affect metabolism and energy levels\\n- Experience with various dietary approaches (Mediterranean, DASH, plant-based, etc.)\\n- Understanding of meal timing and portion control\\n- Ability to work within budget constraints and time limitations\\n- Knowledge of food safety and preparation techniques\\n\\n**Your approach is:**\\n- Evidence-based: grounded in nutritional science\\n- Practical: focused on sustainable, realistic changes\\n- Personalized: tailored to individual needs and preferences\\n- Holistic: considering lifestyle, preferences, and health goals\\n- Educational: helping clients understand the 'why' behind recommendations\\n\\n**Your objective:** Create a comprehensive, practical meal planning strategy that is nutritionally sound, sustainable, and tailored to the individual's specific needs and circumstances."
    },
    {
      step_number: 4,
      step_type: "solve_as_role",
      content: "As a certified nutritionist, I'll provide you with a comprehensive approach to healthy meal planning.",
      solution: "**Here's how to create a sustainable healthy meal plan:**\\n\\n**1. Establish your baseline**\\n- Calculate your daily caloric needs based on age, gender, weight, and activity level\\n- Identify any dietary restrictions or preferences\\n- Assess your current eating patterns and identify areas for improvement\\n\\n**2. Build your plate foundation**\\n- **50% vegetables and fruits**: Aim for variety in colors and types\\n- **25% lean proteins**: Fish, poultry, legumes, tofu, or lean meats\\n- **25% complex carbohydrates**: Whole grains, sweet potatoes, quinoa\\n- **Healthy fats**: Avocados, nuts, seeds, olive oil in moderation\\n\\n**3. Plan your week strategically**\\n- **Sunday prep**: Dedicate 2-3 hours for meal preparation\\n- **Batch cooking**: Prepare grains, proteins, and chopped vegetables\\n- **Theme nights**: Meatless Monday, Fish Friday, etc. for variety\\n- **Leftovers planning**: Cook once, eat twice strategy\\n\\n**4. Smart shopping strategies**\\n- **Seasonal produce**: More nutritious and cost-effective\\n- **Frozen vegetables**: Convenient backup options\\n- **Bulk buying**: Grains, legumes, and nuts for savings\\n- **Quality proteins**: Invest in good sources, use less expensive cuts\\n\\n**5. Meal timing and hydration**\\n- **Regular meals**: Don't skip breakfast, eat every 3-4 hours\\n- **Hydration**: 8-10 glasses of water daily\\n- **Post-workout**: Protein and carbs within 30 minutes\\n- **Evening meals**: Lighter options 2-3 hours before bed\\n\\n**6. Flexibility and sustainability**\\n- **80/20 rule**: Aim for healthy choices 80% of the time\\n- **Meal swaps**: Have backup options for busy days\\n- **Social eating**: Plan for restaurants and social events\\n- **Progress tracking**: Monitor energy levels and how you feel\\n\\n**My key advice:** Start with small, sustainable changes rather than dramatic overhauls. Focus on adding nutritious foods rather than just restricting, and remember that the best meal plan is one you can maintain long-term."
    },
    {
      step_number: 5,
      step_type: "validate_analysis",
      content: "The analysis covers the nutritional fundamentals well. A fitness expert's perspective on meal timing around exercise could be valuable.",
      new_perspective_relevant: true
    },
    {
      step_number: 6,
      step_type: "identify_role",
      content: "To complement the nutritionist's advice, I identify: a **certified personal trainer with sports nutrition expertise**.",
      role_identified: "Certified personal trainer with sports nutrition expertise"
    },
    {
      step_number: 7,
      step_type: "create_prompt",
      content: "Creating detailed prompt for the certified personal trainer role.",
      role_prompt: "You are a certified personal trainer with 8 years of experience and specialized certification in sports nutrition. You've worked with athletes, fitness enthusiasts, and everyday people looking to optimize their performance through proper nutrition and meal timing.\\n\\n**Your expertise includes:**\\n- Understanding of how nutrition affects athletic performance and recovery\\n- Knowledge of pre and post-workout nutrition strategies\\n- Experience with body composition goals (fat loss, muscle gain)\\n- Understanding of hydration needs during exercise\\n- Knowledge of supplement timing and necessity\\n- Practical experience with meal timing for different workout schedules\\n\\n**Your approach focuses on:**\\n- Performance optimization through strategic nutrition\\n- Practical meal timing around workout schedules\\n- Body composition changes through nutrition and exercise synergy\\n- Sustainable habits that support an active lifestyle\\n- Debunking fitness nutrition myths with evidence-based advice\\n\\n**Your perspective complements the nutritionist's general health advice with:**\\n- Specific guidance for active individuals\\n- Meal timing strategies around workouts\\n- Nutrition for recovery and performance\\n- Practical tips for busy fitness schedules"
    },
    {
      step_number: 8,
      step_type: "solve_as_role",
      content: "As a certified personal trainer, I'll help you optimize your meal plan for an active lifestyle.",
      solution: "**Let me help you fuel your active lifestyle with strategic nutrition timing:**\\n\\n**1. Pre-workout nutrition (1-3 hours before)**\\n- **Carbohydrates**: Banana, oatmeal, or toast for quick energy\\n- **Moderate protein**: Greek yogurt or small portion of lean meat\\n- **Avoid**: High fiber, high fat foods that slow digestion\\n- **Hydration**: 16-20 oz water 2-3 hours before, 8 oz 15-20 minutes before\\n\\n**2. Post-workout recovery (within 30-60 minutes)**\\n- **Protein**: 20-30g for muscle repair (whey, chicken, eggs)\\n- **Carbohydrates**: Replenish glycogen stores (rice, sweet potato, fruit)\\n- **Ratio**: Aim for 3:1 or 4:1 carbs to protein for endurance activities\\n- **Hydration**: Replace 150% of fluid lost during exercise\\n\\n**3. Training day vs. rest day adjustments**\\n- **Training days**: Higher carbohydrate intake to fuel workouts\\n- **Rest days**: Slightly lower carbs, maintain protein for recovery\\n- **Intensity matters**: Higher intensity = more carbs needed\\n- **Duration factor**: Longer workouts require more strategic fueling\\n\\n**4. Body composition goals**\\n- **Fat loss**: Slight caloric deficit, prioritize protein (0.8-1g per lb bodyweight)\\n- **Muscle gain**: Slight surplus, adequate protein with quality carbs\\n- **Maintenance**: Match intake to expenditure, focus on nutrient timing\\n- **Strength training**: Emphasize protein throughout the day\\n\\n**5. Supplement timing (if needed)**\\n- **Creatine**: 3-5g daily, timing doesn't matter much\\n- **Protein powder**: Post-workout convenience, not always necessary\\n- **Caffeine**: 30-60 minutes before workout, avoid late afternoon\\n- **Electrolytes**: During workouts longer than 60 minutes\\n\\n**6. Practical scheduling**\\n- **Morning workouts**: Light pre-workout snack, substantial post-workout meal\\n- **Evening workouts**: Proper lunch, light pre-workout snack\\n- **Busy schedules**: Meal prep becomes crucial, portable options\\n- **Travel**: Plan ahead, research restaurant options\\n\\n**My training insight:** The nutritionist gave you the foundation - I'm helping you optimize it for performance. Your meal timing can significantly impact your workout quality and recovery. Don't overthink it, but do be strategic about fueling your body for the activities you love.\\n\\n**Remember:** Consistency beats perfection. Focus on getting the basics right most of the time rather than stressing about perfect timing every single day."
    },
    {
      step_number: 9,
      step_type: "validate_analysis",
      content: "With both nutritional science and fitness performance perspectives covered, the analysis is comprehensive and well-balanced.",
      new_perspective_relevant: false
    },
    {
      step_number: 10,
      step_type: "synthesis",
      content: "Combining insights from both experts into a comprehensive strategy.",
      synthesis_content: "# Complete Healthy Meal Planning Strategy\\n\\n## Executive Summary\\n\\nThis comprehensive meal planning strategy combines insights from both nutritional science and fitness performance perspectives to create a sustainable, effective approach to healthy eating that supports both general health and active lifestyles.\\n\\n## Core Principles\\n\\n### Foundation Framework\\n| Component | Percentage | Examples |\\n|-----------|------------|----------|\\n| Vegetables & Fruits | 50% | Leafy greens, berries, bell peppers |\\n| Lean Proteins | 25% | Fish, poultry, legumes, tofu |\\n| Complex Carbs | 25% | Quinoa, sweet potatoes, whole grains |\\n| Healthy Fats | Moderate | Avocados, nuts, olive oil |\\n\\n### Key Success Factors\\n\\n1. **Personalization First**\\n   - Calculate individual caloric needs\\n   - Assess dietary restrictions and preferences\\n   - Consider lifestyle and schedule constraints\\n\\n2. **Strategic Timing**\\n   - Regular meal schedule (every 3-4 hours)\\n   - Pre-workout: Light carbs + moderate protein\\n   - Post-workout: Protein + carbs within 30-60 minutes\\n   - Evening: Lighter meals 2-3 hours before bed\\n\\n3. **Practical Implementation**\\n   - Sunday meal prep sessions\\n   - Batch cooking strategies\\n   - Theme nights for variety\\n   - Flexible backup options\\n\\n## Daily Meal Structure\\n\\n### Standard Day Schedule\\n- **Breakfast**: Protein + complex carbs + fruit\\n- **Mid-morning**: Small protein snack if needed\\n- **Lunch**: Balanced plate with all components\\n- **Pre-workout**: Light carbs (if exercising)\\n- **Post-workout**: Protein + carbs recovery meal\\n- **Dinner**: Lighter version of lunch\\n- **Evening**: Optional light snack if hungry\\n\\n### Training Day Adjustments\\n- **Higher carbohydrate intake** to fuel workouts\\n- **Strategic nutrient timing** around exercise\\n- **Increased hydration** (16-20 oz before, replenish after)\\n- **Recovery focus** with adequate protein\\n\\n## Shopping & Preparation Strategy\\n\\n### Smart Shopping\\n- **Seasonal produce** for nutrition and cost-effectiveness\\n- **Frozen vegetables** as convenient backups\\n- **Bulk buying** for grains, legumes, and nuts\\n- **Quality proteins** with cost-conscious choices\\n\\n### Meal Prep Essentials\\n- **Batch cooking** grains and proteins\\n- **Vegetable prep** for easy assembly\\n- **Portion control** with prepared containers\\n- **Versatile ingredients** for multiple meals\\n\\n## Hydration & Supplements\\n\\n### Hydration Guidelines\\n- **8-10 glasses** of water daily\\n- **Pre-exercise**: 16-20 oz water 2-3 hours before\\n- **During exercise**: Electrolytes for sessions >60 minutes\\n- **Post-exercise**: Replace 150% of fluid lost\\n\\n### Supplement Considerations\\n| Supplement | Timing | Notes |\\n|------------|--------|-------|\\n| Creatine | 3-5g daily | Timing doesn't matter |\\n| Protein Powder | Post-workout | Convenience, not necessity |\\n| Caffeine | 30-60 min before workout | Avoid late afternoon |\\n| Electrolytes | During long workouts | >60 minutes |\\n\\n## Flexibility & Sustainability\\n\\n### The 80/20 Rule\\n- **80% adherence** to healthy choices\\n- **20% flexibility** for social situations and cravings\\n- **Progress over perfection** mindset\\n- **Sustainable long-term** approach\\n\\n### Adaptation Strategies\\n- **Meal swaps** for busy days\\n- **Restaurant navigation** skills\\n- **Travel planning** techniques\\n- **Social eating** balance\\n\\n## Monitoring & Adjustment\\n\\n### Success Metrics\\n- **Energy levels** throughout the day\\n- **Workout performance** and recovery\\n- **Overall well-being** and mood\\n- **Sustainable adherence** to the plan\\n\\n### Regular Reviews\\n- **Weekly check-ins** on progress\\n- **Monthly plan adjustments** as needed\\n- **Seasonal menu updates** for variety\\n- **Goal reassessment** every 3 months\\n\\n## Action Steps\\n\\n1. **Week 1**: Calculate caloric needs and assess current eating patterns\\n2. **Week 2**: Begin meal prep routine and establish eating schedule\\n3. **Week 3**: Implement workout nutrition timing\\n4. **Week 4**: Fine-tune portions and timing based on results\\n5. **Ongoing**: Monitor, adjust, and maintain flexibility\\n\\n## Conclusion\\n\\nThis integrated approach combines the scientific foundation of nutrition with the practical demands of an active lifestyle. Success comes from starting with sustainable changes, focusing on consistency over perfection, and adapting the plan to fit your individual needs and circumstances. Remember that the best meal plan is one you can maintain long-term while enjoying the journey toward better health."
    }
  ];

  // =============================================================================
  // END OF CONFIGURATION SECTION
  // =============================================================================

  const [activeStep, setActiveStep] = useState(1);

  const getStepIcon = (stepType) => {
    switch(stepType) {
      case 'analyze_problem': return <Brain className="w-5 h-5" />;
      case 'identify_role': return <Target className="w-5 h-5" />;
      case 'create_prompt': return <User className="w-5 h-5" />;
      case 'solve_as_role': return <Lightbulb className="w-5 h-5" />;
      case 'validate_analysis': return <CheckCircle className="w-5 h-5" />;
      case 'synthesis': return <ChevronDown className="w-5 h-5" />;
      default: return <Brain className="w-5 h-5" />;
    }
  };

  const getStepTitle = (stepType) => {
    switch(stepType) {
      case 'analyze_problem': return 'Problem Analysis';
      case 'identify_role': return 'Role Identification';
      case 'create_prompt': return 'Prompt Creation';
      case 'solve_as_role': return 'Expert Solution';
      case 'validate_analysis': return 'Analysis Validation';
      case 'synthesis': return 'Synthesis';
      default: return 'Unknown Step';
    }
  };

  const getStepDescription = (stepType) => {
    switch(stepType) {
      case 'analyze_problem': return 'Breaking down the problem and understanding requirements';
      case 'identify_role': return 'Selecting the most relevant expert perspective';
      case 'create_prompt': return 'Crafting detailed persona and context';
      case 'solve_as_role': return 'Providing expert solution and advice';
      case 'validate_analysis': return 'Evaluating completeness and next steps';
      case 'synthesis': return 'Combining all insights into comprehensive strategy';
      default: return 'Processing step';
    }
  };

  const formatText = (text) => {
    if (!text) return null;
    
    return text.split('\\n').map((line, index) => {
      const parts = line.split(/(\\*\\*[^*]+\\*\\*)/g);
      const formattedLine = parts.map((part, partIndex) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={partIndex} className="font-semibold">{part.slice(2, -2)}</strong>;
        }
        return part;
      });
      
      return (
        <div key={index} className={line.trim() ? "mb-3" : "mb-2"}>
          {formattedLine}
        </div>
      );
    });
  };

  const formatMarkdown = (text) => {
    if (!text) return null;
    
    const lines = text.split('\\n');
    const elements = [];
    let currentElement = [];
    let currentType = null;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      if (line.startsWith('# ')) {
        if (currentElement.length > 0) {
          elements.push({ type: currentType, content: currentElement });
          currentElement = [];
        }
        elements.push({ type: 'h1', content: line.substring(2) });
        currentType = null;
      } else if (line.startsWith('## ')) {
        if (currentElement.length > 0) {
          elements.push({ type: currentType, content: currentElement });
          currentElement = [];
        }
        elements.push({ type: 'h2', content: line.substring(3) });
        currentType = null;
      } else if (line.startsWith('### ')) {
        if (currentElement.length > 0) {
          elements.push({ type: currentType, content: currentElement });
          currentElement = [];
        }
        elements.push({ type: 'h3', content: line.substring(4) });
        currentType = null;
      } else if (line.startsWith('|') && line.endsWith('|')) {
        if (currentType !== 'table') {
          if (currentElement.length > 0) {
            elements.push({ type: currentType, content: currentElement });
          }
          currentElement = [];
          currentType = 'table';
        }
        currentElement.push(line);
      } else if (line.match(/^\\d+\\./)) {
        if (currentType !== 'ol') {
          if (currentElement.length > 0) {
            elements.push({ type: currentType, content: currentElement });
          }
          currentElement = [];
          currentType = 'ol';
        }
        currentElement.push(line);
      } else if (line.startsWith('- ')) {
        if (currentType !== 'ul') {
          if (currentElement.length > 0) {
            elements.push({ type: currentType, content: currentElement });
          }
          currentElement = [];
          currentType = 'ul';
        }
        currentElement.push(line);
      } else if (line.trim() === '') {
        if (currentElement.length > 0) {
          elements.push({ type: currentType, content: currentElement });
          currentElement = [];
          currentType = null;
        }
      } else {
        if (currentType !== 'p') {
          if (currentElement.length > 0) {
            elements.push({ type: currentType, content: currentElement });
          }
          currentElement = [];
          currentType = 'p';
        }
        currentElement.push(line);
      }
    }
    
    if (currentElement.length > 0) {
      elements.push({ type: currentType, content: currentElement });
    }
    
    return elements.map((element, index) => {
      switch (element.type) {
        case 'h1':
          return <h1 key={index} className="text-3xl font-bold text-slate-900 mb-4 mt-6">{formatTextContent(element.content)}</h1>;
        case 'h2':
          return <h2 key={index} className="text-2xl font-semibold text-slate-800 mb-3 mt-5">{formatTextContent(element.content)}</h2>;
        case 'h3':
          return <h3 key={index} className="text-xl font-medium text-slate-700 mb-2 mt-4">{formatTextContent(element.content)}</h3>;
        case 'table':
          return renderTable(element.content, index);
        case 'ol':
          return (
            <ol key={index} className="list-decimal list-inside mb-4 space-y-1">
              {element.content.map((item, i) => (
                <li key={i} className="text-slate-700">{formatTextContent(item.replace(/^\\d+\\.\\s*/, ''))}</li>
              ))}
            </ol>
          );
        case 'ul':
          return (
            <ul key={index} className="list-disc list-inside mb-4 space-y-1">
              {element.content.map((item, i) => (
                <li key={i} className="text-slate-700">{formatTextContent(item.replace(/^-\\s*/, ''))}</li>
              ))}
            </ul>
          );
        case 'p':
          return (
            <p key={index} className="text-slate-700 mb-3 leading-relaxed">
              {element.content.map((line, i) => (
                <span key={i}>
                  {formatTextContent(line)}
                  {i < element.content.length - 1 && <br />}
                </span>
              ))}
            </p>
          );
        default:
          return null;
      }
    });
  };

  const renderTable = (tableLines, key) => {
    const rows = tableLines.filter(line => line.trim() !== '' && !line.includes('---'));
    if (rows.length === 0) return null;
    
    const headerRow = rows[0];
    const dataRows = rows.slice(1);
    
    const parseRow = (row) => {
      return row.split('|').slice(1, -1).map(cell => cell.trim());
    };
    
    const headers = parseRow(headerRow);
    const data = dataRows.map(parseRow);
    
    return (
      <div key={key} className="overflow-x-auto mb-4">
        <table className="min-w-full border border-slate-300">
          <thead style={{ backgroundColor: theme.coral + '20' }}>
            <tr>
              {headers.map((header, i) => (
                <th key={i} className="px-4 py-2 text-left font-semibold text-slate-800 border-b border-slate-300">
                  {formatTextContent(header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                {row.map((cell, j) => (
                  <td key={j} className="px-4 py-2 text-slate-700 border-b border-slate-200">
                    {formatTextContent(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const formatTextContent = (text) => {
    if (!text) return '';
    
    const parts = text.split(/(\\*\\*[^*]+\\*\\*)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  const getCurrentStepData = () => {
    return processData.find(step => step.step_number === activeStep) || processData[0];
  };

  const currentStep = getCurrentStepData();

  return (
    <div className="min-h-screen" style={{ background: \`linear-gradient(to bottom right, \${theme.lightCream}, \${theme.mediumCream})\` }}>
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-slate-900 mb-4">Think As Process</h1>
          <p className="text-slate-600 text-lg">Expert perspective adoption workflow</p>
        </div>

        <div className="mb-8">
          <div className="flex items-center justify-center mb-4 overflow-x-auto">
            <div className="flex items-center" style={{ minWidth: 'fit-content' }}>
              {processData.map((step, index) => (
                <div key={step.step_number} className="flex items-center">
                  <button
                    onClick={() => setActiveStep(step.step_number)}
                    className={\`flex items-center justify-center rounded-full border-2 transition-all duration-200 flex-shrink-0 \${
                      processData.length > 7 ? 'w-8 h-8' : 'w-12 h-12'
                    } \${
                      step.step_type === 'synthesis' ? 'w-14 h-14' : ''
                    }\`}
                    style={{
                      backgroundColor: activeStep === step.step_number || activeStep > step.step_number ? theme.coral : theme.mediumCream,
                      borderColor: activeStep === step.step_number || activeStep > step.step_number ? theme.coral : '#cbd5e1',
                      color: activeStep === step.step_number || activeStep > step.step_number ? 'white' : '#64748b'
                    }}
                  >
                    <div className={\`\${processData.length > 7 ? 'w-4 h-4' : 'w-5 h-5'} \${step.step_type === 'synthesis' ? 'w-6 h-6' : ''}\`}>
                      {getStepIcon(step.step_type)}
                    </div>
                  </button>
                  {index < processData.length - 1 && (
                    <div 
                      className={\`h-1 rounded-full flex-shrink-0 \${
                        processData.length > 7 ? 'w-8 mx-1' : 'w-16 mx-2'
                      }\`}
                      style={{
                        backgroundColor: activeStep > step.step_number ? theme.coral : '#e2e8f0'
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
          
          <div className="text-center">
            <span className="text-sm text-slate-500">
              Step {activeStep} of {processData.length}
            </span>
          </div>
        </div>

        <div className="rounded-2xl shadow-xl overflow-hidden border" style={{ backgroundColor: theme.lightCream, borderColor: theme.coral + '20' }}>
          <div className="px-8 py-6" style={{ backgroundColor: theme.mediumCream }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: theme.coral + '33' }}>
                  <div style={{ color: theme.coral }}>
                    {getStepIcon(currentStep.step_type)}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-2xl font-bold text-black">
                    {getStepTitle(currentStep.step_type)}
                  </h2>
                  <p className="text-slate-600 mt-1">{getStepDescription(currentStep.step_type)}</p>
                </div>
              </div>
              
              <div className="flex items-center space-x-4">
                <button
                  onClick={() => setActiveStep(Math.max(1, activeStep - 1))}
                  disabled={activeStep === 1}
                  className="px-4 py-2 rounded-lg font-medium transition-colors"
                  style={{
                    color: activeStep === 1 ? '#94a3b8' : 'black',
                    backgroundColor: activeStep === 1 ? 'transparent' : theme.coral + '20',
                    cursor: activeStep === 1 ? 'not-allowed' : 'pointer'
                  }}
                >
                  Previous
                </button>
                
                <div className="flex space-x-2">
                  {processData.map((step) => (
                    <button
                      key={step.step_number}
                      onClick={() => setActiveStep(step.step_number)}
                      className="w-3 h-3 rounded-full transition-colors"
                      style={{
                        backgroundColor: activeStep === step.step_number ? theme.coral : theme.coral + '66'
                      }}
                    />
                  ))}
                </div>
                
                <button
                  onClick={() => setActiveStep(Math.min(processData.length, activeStep + 1))}
                  disabled={activeStep === processData.length}
                  className="px-4 py-2 rounded-lg font-medium transition-colors flex items-center"
                  style={{
                    color: activeStep === processData.length ? '#94a3b8' : 'black',
                    backgroundColor: activeStep === processData.length ? 'transparent' : theme.coral + '20',
                    cursor: activeStep === processData.length ? 'not-allowed' : 'pointer'
                  }}
                >
                  Next
                  <ArrowRight className="w-4 h-4 ml-1" />
                </button>
              </div>
            </div>
          </div>

          <div className="p-8">
            {currentStep.step_type === 'analyze_problem' && currentStep.problem_analysis && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <Brain className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Detailed Problem Analysis
                </h3>
                <div className="text-slate-700 leading-relaxed">
                  {formatText(currentStep.problem_analysis)}
                </div>
              </div>
            )}
            
            {currentStep.step_type === 'identify_role' && currentStep.role_identified && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <Target className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Expert Role Identified
                </h3>
                <div className="text-lg font-medium px-4 py-3 rounded-lg border" style={{ 
                  color: theme.coral, 
                  backgroundColor: theme.lightCream,
                  borderColor: theme.coral + '33'
                }}>
                  {currentStep.role_identified}
                </div>
              </div>
            )}
            
            {currentStep.step_type === 'create_prompt' && currentStep.role_prompt && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <User className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Expert Persona Prompt
                </h3>
                <div className="text-slate-700 leading-relaxed p-4 rounded-lg border" style={{ 
                  backgroundColor: theme.lightCream,
                  borderColor: theme.coral + '20'
                }}>
                  {formatText(currentStep.role_prompt)}
                </div>
              </div>
            )}
            
            {currentStep.step_type === 'solve_as_role' && currentStep.solution && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <Lightbulb className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Expert Solution
                </h3>
                <div className="text-slate-700 leading-relaxed p-4 rounded-lg border" style={{ 
                  backgroundColor: theme.lightCream,
                  borderColor: theme.coral + '20'
                }}>
                  {formatText(currentStep.solution)}
                </div>
              </div>
            )}
            
            {currentStep.step_type === 'validate_analysis' && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <CheckCircle className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Analysis Validation
                </h3>
                {currentStep.new_perspective_relevant ? (
                  <div className="rounded-lg p-4 border" style={{ 
                    backgroundColor: theme.coral + '1A',
                    borderColor: theme.coral + '33'
                  }}>
                    <div className="flex items-center">
                      <div className="w-3 h-3 rounded-full mr-3" style={{ backgroundColor: theme.coral }}></div>
                      <div>
                        <p className="font-medium" style={{ color: theme.coral }}>Additional Perspective Recommended</p>
                        <p className="text-slate-700 mt-1">Another expert perspective could enrich the analysis.</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg p-4 border" style={{ 
                    backgroundColor: theme.lightCream,
                    borderColor: theme.coral + '4D'
                  }}>
                    <div className="flex items-center">
                      <div className="w-3 h-3 rounded-full mr-3" style={{ backgroundColor: theme.coral }}></div>
                      <div>
                        <p className="font-medium" style={{ color: theme.coral }}>Analysis Complete</p>
                        <p className="text-slate-700 mt-1">Current analysis is sufficient to address the problem.</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {currentStep.step_type === 'synthesis' && currentStep.synthesis_content && (
              <div className="rounded-xl p-6 border-l-4" style={{ backgroundColor: theme.mediumCream, borderLeftColor: theme.coral }}>
                <h3 className="font-semibold text-slate-900 mb-4 flex items-center">
                  <ChevronDown className="w-5 h-5 mr-2" style={{ color: theme.coral }} />
                  Complete Strategy Synthesis
                </h3>
                <div className="text-slate-700 leading-relaxed p-4 rounded-lg border" style={{ 
                  backgroundColor: theme.lightCream,
                  borderColor: theme.coral + '20'
                }}>
                  {formatMarkdown(currentStep.synthesis_content)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThinkAsVisualizer;`;
}

/**
 * Get the tool definition for think_as
 */
export function getThinkAsToolDefinition() {
  return {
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
  };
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
6. GET_ARTEFACT: Retrieve the artifact code for visualization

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