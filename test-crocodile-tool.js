#!/usr/bin/env node

// Simple test script for crocodile thinking tool
const { checkBrainResponse } = require('./dist/utils/crocodile-thinking.js');

async function testCrocodileThinking() {
  console.log('🧠 Testing Crocodile Thinking Tool\n');

  // Test cases with different types of content
  const testCases = [
    {
      name: 'Sales Language (should BLOCK)',
      text: 'You need to buy our premium solution. Schedule a call to discuss pricing and invest in our software.',
      expectedResponse: 'BLOCK'
    },
    {
      name: 'Helping Language (should PASS)',
      text: 'We help companies solve budget management challenges. Other organizations found this improved their efficiency by 40%.',
      expectedResponse: 'PASS'
    },
    {
      name: 'Technical Jargon (should SIMPLIFY)',
      text: 'Our API framework leverages advanced architecture to optimize your infrastructure deployment process.',
      expectedResponse: 'SIMPLIFY'
    },
    {
      name: 'Simple and Direct (should PASS)',
      text: 'Quick and easy solution that helps fix your problem. Simple setup, fast results.',
      expectedResponse: 'PASS'
    }
  ];

  let passedTests = 0;
  let totalTests = testCases.length;

  for (const testCase of testCases) {
    try {
      console.log(`📝 Testing: ${testCase.name}`);
      console.log(`   Text: "${testCase.text}"`);

      const result = await checkBrainResponse(testCase.text, undefined, 'sales', 'new', 'standard');
      
      console.log(`   Response: ${result.overall_response} (${result.confidence}% confidence)`);
      console.log(`   Expected: ${testCase.expectedResponse}`);
      
      const success = result.overall_response === testCase.expectedResponse;
      console.log(`   Result: ${success ? '✅ PASS' : '❌ FAIL'}`);
      
      if (success) {
        passedTests++;
      }

      // Show some details
      console.log(`   Triggers: +${result.triggers.positive.length} -${result.triggers.negative.length} ~${result.triggers.simplification.length}`);
      
      if (result.recommendations.immediate.length > 0) {
        console.log(`   Recommendation: ${result.recommendations.immediate[0]}`);
      }
      
      console.log('');

    } catch (error) {
      console.log(`   ❌ ERROR: ${error.message}`);
      console.log('');
    }
  }

  console.log(`🏁 Test Results: ${passedTests}/${totalTests} tests passed`);
  
  if (passedTests === totalTests) {
    console.log('🎉 All tests passed! Crocodile thinking tool is working correctly.');
  } else {
    console.log('⚠️  Some tests failed. Check the implementation.');
  }
}

// Run the test
testCrocodileThinking().catch(console.error);