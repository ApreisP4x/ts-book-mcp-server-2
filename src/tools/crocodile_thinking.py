# =======================
# CROCODILE THINKING TOOL
# =======================
# File: utils/crocodile_thinking.py

from fastmcp import FastMCP
from pydantic import BaseModel, Field
from typing import Dict, List, Any, Optional
import json
import logging

class CrocodileAnalysisData(BaseModel):
    text: str = Field(..., description="The text or conversation to analyze")
    audience: Optional[str] = Field(None, description="Target audience description")
    intent: Optional[str] = Field(None, description="Intent: sales, teaching, problem_solving, informational, other")
    relationship: Optional[str] = Field(None, description="Relationship: new, existing, trusted")
    analysis_depth: str = Field("standard", description="Level of analysis: quick, standard, comprehensive")

class TriggerItem(BaseModel):
    text: str
    trigger_type: str
    impact: str  # high, medium, low
    explanation: str
    location: List[int]

def setup_crocodile_thinking_tool(mcp: FastMCP):
    """Setup the crocodile thinking analysis tool with FastMCP"""
    
    @mcp.tool()
    async def check_brain_response(
        text: str = Field(..., description="The text or conversation to analyze"),
        audience: Optional[str] = Field(None, description="Target audience description"),
        intent: Optional[str] = Field(None, description="Intent: sales, teaching, problem_solving, informational, other"),
        relationship: Optional[str] = Field(None, description="Relationship: new, existing, trusted"),
        analysis_depth: str = Field("standard", description="Level of analysis: quick, standard, comprehensive")
    ) -> str:
        """Analyzes how the primitive 'crocodile brain' will respond to text/communication.
        
        This tool helps understand how communication will be received at the most fundamental 
        neurological level, predicting whether messages will be allowed to PASS, be SIMPLIFIED, 
        or be BLOCKED entirely.

        The crocodile brain (reptilian brain) is the gatekeeper of all information entering 
        our consciousness. It makes split-second decisions based on survival instincts.

        Key responses:
        - PASS: Information is safe, simple, and survival-relevant
        - SIMPLIFY: Complex but potentially useful information gets reduced
        - BLOCK: Threatening, salesy, or irrelevant information is rejected

        Positive triggers that help PASS:
        - Problem/pain recognition
        - Helping language (not selling)
        - Concrete benefits with numbers
        - Simple, clear language
        - Social proof and success stories

        Negative triggers that cause BLOCK:
        - Sales/taking language (buy, cost, invest)
        - Time threats (schedule a call, book time)
        - Business jargon and complexity
        - Pressure or authority claims
        - Abstract buzzwords

        Returns a detailed analysis with:
        - Overall response prediction
        - Confidence score
        - Specific triggers found
        - Brain pathway simulation
        - Actionable recommendations
        """
        
        try:
            analysis_data = CrocodileAnalysisData(
                text=text,
                audience=audience,
                intent=intent,
                relationship=relationship,
                analysis_depth=analysis_depth
            )
            
            # Perform the analysis
            result = perform_crocodile_analysis(analysis_data)
            
            return json.dumps(result, indent=2)
            
        except Exception as e:
            error_result = {
                "error": str(e),
                "status": "failed"
            }
            return json.dumps(error_result, indent=2)


def perform_crocodile_analysis(data: CrocodileAnalysisData) -> Dict[str, Any]:
    """Main analysis function that processes text for crocodile brain triggers"""
    
    # Detect triggers
    positive_triggers = detect_positive_triggers(data.text)
    negative_triggers = detect_negative_triggers(data.text)
    simplification_triggers = detect_simplification_triggers(data.text)
    
    # Calculate overall response
    overall_response = calculate_overall_response(
        positive_triggers, 
        negative_triggers, 
        simplification_triggers
    )
    
    # Calculate confidence
    confidence = calculate_confidence(
        positive_triggers,
        negative_triggers,
        simplification_triggers,
        data
    )
    
    # Generate brain pathway
    brain_pathway = generate_brain_pathway(
        overall_response,
        positive_triggers,
        negative_triggers,
        data.text
    )
    
    # Generate recommendations
    recommendations = generate_recommendations(
        positive_triggers,
        negative_triggers,
        simplification_triggers,
        data
    )
    
    # Build result
    result = {
        "overall_response": overall_response,
        "confidence": confidence,
        "triggers": {
            "positive": [t.dict() for t in positive_triggers],
            "negative": [t.dict() for t in negative_triggers],
            "simplification": [t.dict() for t in simplification_triggers]
        },
        "brain_pathway": brain_pathway,
        "recommendations": recommendations,
        "status": "success"
    }
    
    # Add sentence analysis for comprehensive depth
    if data.analysis_depth == "comprehensive":
        result["sentence_analysis"] = analyze_sentences(
            data.text,
            positive_triggers,
            negative_triggers,
            simplification_triggers
        )
    
    return result


def detect_positive_triggers(text: str) -> List[TriggerItem]:
    """Detect positive triggers using string methods"""
    triggers = []
    text_lower = text.lower()
    
    # Problem recognition patterns
    problem_words = ["struggle", "challenge", "problem", "pain", "frustrat", "difficult", "hard time"]
    for word in problem_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="problem_recognition",
                impact="high",
                explanation="Acknowledges a pain point the reader likely experiences",
                location=[pos, pos+len(word)]
            ))
    
    # Helping language
    helping_words = ["help", "assist", "support", "solve", "fix", "improve", "easier"]
    for word in helping_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="helping_language",
                impact="high",
                explanation="Positions as helping rather than selling",
                location=[pos, pos+len(word)]
            ))
    
    # Concrete benefits (look for numbers with %)
    if "%" in text:
        # Find percentage mentions
        parts = text.split("%")
        for i, part in enumerate(parts[:-1]):
            # Find the number before %
            words = part.split()
            if words:
                last_word = words[-1]
                if any(c.isdigit() for c in last_word):
                    pos = text.find(last_word + "%")
                    triggers.append(TriggerItem(
                        text=last_word + "%",
                        trigger_type="concrete_benefit",
                        impact="high",
                        explanation="Specific, measurable outcomes appeal to survival instincts",
                        location=[pos, pos+len(last_word)+1]
                    ))
    
    # Simple language
    simple_words = ["simple", "easy", "quick", "fast", "straightforward"]
    for word in simple_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="simplicity",
                impact="medium",
                explanation="Promises low cognitive load",
                location=[pos, pos+len(word)]
            ))
    
    # Social proof
    social_patterns = ["other companies", "other people", "others have", "customer said", "they found"]
    for pattern in social_patterns:
        if pattern in text_lower:
            pos = text_lower.find(pattern)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(pattern)],
                trigger_type="social_proof",
                impact="medium",
                explanation="Shows others have safely benefited",
                location=[pos, pos+len(pattern)]
            ))
    
    return triggers


def detect_negative_triggers(text: str) -> List[TriggerItem]:
    """Detect negative triggers using string methods"""
    triggers = []
    text_lower = text.lower()
    
    # Sales/taking language
    sales_words = ["buy", "purchase", "invest", "pay", "cost", "price", "budget"]
    for word in sales_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="sales_language",
                impact="high",
                explanation="Triggers resource protection instincts",
                location=[pos, pos+len(word)]
            ))
    
    # Time threats
    time_patterns = ["schedule a call", "book time", "schedule a meeting", "book a demo"]
    for pattern in time_patterns:
        if pattern in text_lower:
            pos = text_lower.find(pattern)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(pattern)],
                trigger_type="time_threat",
                impact="high",
                explanation="Perceived as taking valuable time",
                location=[pos, pos+len(pattern)]
            ))
    
    # Business jargon
    jargon_words = ["solution", "leverage", "synerg", "optimize", "revolutionize", "transform"]
    for word in jargon_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="business_jargon",
                impact="medium",
                explanation="Abstract language that requires processing",
                location=[pos, pos+len(word)]
            ))
    
    # Complexity
    complex_words = ["implement", "integrate", "deploy", "configure", "setup"]
    for word in complex_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="complexity",
                impact="medium",
                explanation="Implies difficult or time-consuming process",
                location=[pos, pos+len(word)]
            ))
    
    # Pressure
    pressure_words = ["must", "need to", "should", "have to", "required"]
    for phrase in pressure_words:
        if phrase in text_lower:
            pos = text_lower.find(phrase)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(phrase)],
                trigger_type="pressure",
                impact="high",
                explanation="Creates feeling of being controlled",
                location=[pos, pos+len(phrase)]
            ))
    
    # Superiority claims
    superior_words = ["expert", "leader", "best", "premium", "superior"]
    for word in superior_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="superiority_claim",
                impact="medium",
                explanation="Triggers skepticism and defensive response",
                location=[pos, pos+len(word)]
            ))
    
    return triggers


def detect_simplification_triggers(text: str) -> List[TriggerItem]:
    """Detect simplification triggers using string methods"""
    triggers = []
    text_lower = text.lower()
    
    # Technical terms
    tech_words = ["api", "sdk", "framework", "architecture", "infrastructure"]
    for word in tech_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="technical_term",
                impact="high",
                explanation="Requires technical knowledge to understand",
                location=[pos, pos+len(word)]
            ))
    
    # Process complexity
    process_words = ["process", "procedure", "methodology", "workflow", "pipeline"]
    for word in process_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="process_complexity",
                impact="medium",
                explanation="Multi-step concepts need simplification",
                location=[pos, pos+len(word)]
            ))
    
    # Abstract benefits
    abstract_words = ["efficiency", "productivity", "scalability", "flexibility"]
    for word in abstract_words:
        if word in text_lower:
            pos = text_lower.find(word)
            triggers.append(TriggerItem(
                text=text[pos:pos+len(word)],
                trigger_type="abstract_benefit",
                impact="medium",
                explanation="Needs concrete examples to be meaningful",
                location=[pos, pos+len(word)]
            ))
    
    return triggers


def calculate_overall_response(
    positive: List[TriggerItem],
    negative: List[TriggerItem],
    simplification: List[TriggerItem]
) -> str:
    """Calculate the overall crocodile brain response"""
    
    # Calculate weighted scores
    positive_score = sum(
        3 if t.impact == "high" else 2 if t.impact == "medium" else 1
        for t in positive
    )
    negative_score = sum(
        3 if t.impact == "high" else 2 if t.impact == "medium" else 1
        for t in negative
    )
    simplification_score = sum(
        3 if t.impact == "high" else 2 if t.impact == "medium" else 1
        for t in simplification
    )
    
    # Any high-impact negative trigger likely causes BLOCK
    if any(t.impact == "high" for t in negative) or negative_score > positive_score * 1.5:
        return "BLOCK"
    
    # High simplification needs indicate SIMPLIFY response
    if simplification_score > positive_score or len(simplification) > len(positive):
        return "SIMPLIFY"
    
    # Otherwise, if positive outweighs negative, PASS
    return "PASS"


def calculate_confidence(
    positive: List[TriggerItem],
    negative: List[TriggerItem],
    simplification: List[TriggerItem],
    data: CrocodileAnalysisData
) -> int:
    """Calculate confidence score for the analysis"""
    
    total_triggers = len(positive) + len(negative) + len(simplification)
    
    # Base confidence on trigger detection
    confidence = min(70 + (total_triggers * 5), 95)
    
    # Adjust based on context availability
    if data.audience or data.intent or data.relationship:
        confidence = min(confidence + 5, 100)
    
    # Reduce confidence if triggers are conflicting
    has_conflict = len(positive) > 0 and len(negative) > 0
    if has_conflict:
        confidence = max(confidence - 10, 50)
    
    return int(confidence)


def generate_brain_pathway(
    response: str,
    positive: List[TriggerItem],
    negative: List[TriggerItem],
    text: str
) -> Dict[str, str]:
    """Generate the brain pathway narrative"""
    
    if response == "BLOCK":
        crocodile_reaction = f"Threat detected! The crocodile brain immediately activates defensive mechanisms. {negative[0].explanation if negative else 'Perceived danger to resources or status.'}"
        limbic_enrichment = "Emotions of distrust, annoyance, or fear are triggered. The message feels 'wrong' or 'pushy'."
        neocortex_validation = "Logical brain confirms the rejection: 'This is not in my best interest.'"
    
    elif response == "SIMPLIFY":
        crocodile_reaction = "Information seems potentially useful but too complex. The crocodile brain strips away details to find core value."
        limbic_enrichment = "Mild interest mixed with confusion. The emotional system seeks clarity."
        neocortex_validation = "Logical brain attempts to reconstruct meaning from simplified concepts, may miss important nuances."
    
    else:  # PASS
        crocodile_reaction = f"Safe and valuable information detected. {positive[0].explanation if positive else 'The message addresses survival needs or opportunities.'}"
        limbic_enrichment = "Positive emotions engaged - curiosity, hope, or excitement. This 'feels right'."
        neocortex_validation = "Logical brain validates the positive assessment and prepares for action."
    
    return {
        "crocodile_reaction": crocodile_reaction,
        "limbic_enrichment": limbic_enrichment,
        "neocortex_validation": neocortex_validation
    }


def generate_recommendations(
    positive: List[TriggerItem],
    negative: List[TriggerItem],
    simplification: List[TriggerItem],
    data: CrocodileAnalysisData
) -> Dict[str, List[str]]:
    """Generate actionable recommendations"""
    
    immediate = []
    strategic = []
    
    # Address high-impact negative triggers first
    for trigger in negative:
        if trigger.impact == "high":
            if trigger.trigger_type == "sales_language":
                immediate.append(f"Replace '{trigger.text}' with helping-focused language")
            elif trigger.trigger_type == "time_threat":
                immediate.append(f"Reframe '{trigger.text}' as sharing valuable insights")
            elif trigger.trigger_type == "pressure":
                immediate.append(f"Remove '{trigger.text}' and use inviting language instead")
    
    # Address simplification needs
    if len(simplification) > 2:
        strategic.append("Break complex concepts into smaller, digestible pieces")
        strategic.append("Use analogies or stories to make abstract concepts concrete")
    
    # Context-specific recommendations
    if data.intent == "sales" and data.relationship == "new":
        strategic.append("Lead with a specific problem you solve, not your solution")
        strategic.append("Share a brief success story before making any request")
    
    # General strategic recommendations
    if len(negative) > len(positive):
        strategic.append("Shift focus from 'what you want' to 'how you help'")
        strategic.append("Add more emotional engagement through relatable examples")
    
    return {
        "immediate": immediate,
        "strategic": strategic
    }


def analyze_sentences(
    text: str,
    positive: List[TriggerItem],
    negative: List[TriggerItem],
    simplification: List[TriggerItem]
) -> List[Dict[str, Any]]:
    """Analyze text sentence by sentence"""
    
    # Simple sentence splitting (basic implementation without regex)
    sentences = []
    current = []
    
    for char in text:
        current.append(char)
        if char in '.!?':
            sentence = ''.join(current).strip()
            if sentence:
                sentences.append(sentence)
            current = []
    
    # Add remaining text if any
    if current:
        sentence = ''.join(current).strip()
        if sentence:
            sentences.append(sentence)
    
    results = []
    for sentence in sentences:
        sentence_lower = sentence.lower()
        sentence_triggers = []
        response = "PASS"
        
        # Check which triggers appear in this sentence
        has_negative = any(trigger.text.lower() in sentence_lower for trigger in negative)
        has_simplification = any(trigger.text.lower() in sentence_lower for trigger in simplification)
        
        if has_negative:
            response = "BLOCK"
            sentence_triggers.extend([t.trigger_type for t in negative if t.text.lower() in sentence_lower])
        elif has_simplification:
            response = "SIMPLIFY"
            sentence_triggers.extend([t.trigger_type for t in simplification if t.text.lower() in sentence_lower])
        
        # Generate suggestion if needed
        suggestion = None
        if response == "BLOCK":
            suggestion = "Rewrite focusing on how this helps the reader, not what you want"
        elif response == "SIMPLIFY":
            suggestion = "Break this into simpler concepts or use an analogy"
        
        results.append({
            "sentence": sentence,
            "response": response,
            "triggers": sentence_triggers,
            "suggestion": suggestion
        })
    
    return results