const env = require('../config/env');

async function addGenerativeTriage(report) {
  if (!env.geminiApiKey || !/^[a-z0-9][a-z0-9.-]*$/i.test(env.geminiModel)) return;

  // Only enumerated categories and a boolean are shared with the provider.
  const context = JSON.stringify({
    disasterType: report.disasterType,
    preliminaryPriority: report.priority,
    requestedCategories: [...new Set(report.resources.map((item) => item.category))],
    hasCoordinates: report.location.lat !== undefined && report.location.lng !== undefined,
  });
  const prompt = [
    'Draft one short verification question for a disaster-relief coordinator.',
    'Use only the supplied context. Do not infer facts, approve resources, or give instructions for emergency treatment or field response.',
    'Return a single plain-text question of at most 180 characters.',
    context,
  ].join('\n');

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!response.ok) return;

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts;
    const question = Array.isArray(parts)
      ? parts.find((part) => !part.thought && typeof part.text === 'string')?.text.trim()
      : '';
    if (question && question.length <= 180 && /^[^?\r\n]+\?$/.test(question)) {
      report.aiAssessment.missingInfo.push(`Gemini verification prompt: ${question}`);
    }
  } catch {
    // The local assessment and report submission still work during provider outages.
  }
}

module.exports = { addGenerativeTriage };
