// The only file that talks to the AI provider, so it can be swapped in one place
export const aiAvailable = () => Boolean(process.env.GEMINI_API_KEY) && process.env.AI_ENABLED !== 'false';

// Sends instructions and data, and returns the model's JSON reply
export async function askModel(system, input, timeoutMs = 4000) {
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: input }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(timeoutMs), // never wait for ever
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);

  const data = await res.json();
  // the provider refused to read it at all
  if (data.promptFeedback?.blockReason) throw Object.assign(new Error('Blocked by Gemini'), { blocked: true });
  return JSON.parse(data.candidates[0].content.parts[0].text);
}
