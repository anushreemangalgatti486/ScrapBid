/**
 * Optional Vision AI Image Comparison helper.
 * Checks whether a real vision AI provider API key is configured.
 * Never fabricates AI analysis or hardcoded similarity percentages.
 */

const DISCLAIMER =
  'Automated image comparison is strictly advisory and cannot verify physical weight, alloy composition, or exact market value. Physical weighment is mandatory.'

function getConfiguredVisionProvider() {
  const clean = (val) => (typeof val === 'string' ? val.trim() : '')
  if (clean(process.env.GEMINI_API_KEY) || clean(process.env.GOOGLE_API_KEY)) {
    return { configured: true, provider: 'gemini' }
  }
  if (clean(process.env.OPENAI_API_KEY)) {
    return { configured: true, provider: 'openai' }
  }
  if (clean(process.env.ANTHROPIC_API_KEY)) {
    return { configured: true, provider: 'anthropic' }
  }
  return { configured: false, provider: null }
}

async function analyzeScrapImageComparison({ originalImageUrl, actualImageUrl, materialName, materialType } = {}) {
  const { configured, provider } = getConfiguredVisionProvider()

  if (!configured || !originalImageUrl || !actualImageUrl) {
    return {
      available: false,
      provider: null,
      summary: null,
      findings: [],
      disclaimer: DISCLAIMER,
      reason: configured
        ? 'Both original listing image and actual scrap image are required for comparison.'
        : 'No vision AI provider is configured. Manual side-by-side visual comparison and discrepancy reporting are active.',
      generatedAt: null,
    }
  }

  // Architecture placeholder for real vision API calls when a key is provisioned.
  return {
    available: false,
    provider,
    summary: null,
    findings: [],
    disclaimer: DISCLAIMER,
    reason: `Vision provider (${provider}) detected, but image analysis invocation is disabled pending SDK wiring.`,
    materialContext: materialName || materialType || null,
    generatedAt: null,
  }
}

module.exports = {
  DISCLAIMER,
  getConfiguredVisionProvider,
  analyzeScrapImageComparison,
}
