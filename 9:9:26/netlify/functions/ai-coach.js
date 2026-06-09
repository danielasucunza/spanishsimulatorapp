const MODEL = process.env.OPENAI_FEEDBACK_MODEL || "gpt-5-mini";

exports.handler = async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Use POST for AI coaching." });
  }

  if (!process.env.OPENAI_API_KEY) {
    return json(500, { error: "OPENAI_API_KEY is not set." });
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const {
      moduleTitle = "Travel Spanish",
      prompt = "",
      answer = "",
      modelAnswer = "",
      completeAnswer = "",
      tip = ""
    } = body;

    if (!answer.trim()) {
      return json(400, { error: "Missing student answer." });
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: MODEL,
        input: `
You are a warm Spanish travel coach for adult English-speaking learners.
Module: ${moduleTitle}
Prompt: ${prompt}
Student answer: ${answer}
Model answer: ${modelAnswer}
More complete answer: ${completeAnswer}
Teaching note: ${tip}

Give concise, practical feedback. Prioritize communication, not perfection.
Return only valid JSON:
{
  "summary": "one warm sentence",
  "naturalAnswer": "a natural corrected Spanish answer",
  "completeAnswer": "a slightly more complete Spanish answer",
  "tips": ["2 short useful tips"]
}
`,
        max_output_tokens: 650
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || "AI coach request failed.");
    }

    return json(200, parseFeedback(extractText(data), modelAnswer, completeAnswer));
  } catch (error) {
    return json(500, { error: "AI coach failed.", details: error.message });
  }
};

function extractText(data) {
  if (data.output_text) return data.output_text;
  const pieces = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.text) pieces.push(content.text);
      if (content.output_text) pieces.push(content.output_text);
    }
  }
  return pieces.join("\n");
}

function parseFeedback(text, modelAnswer, completeAnswer) {
  try {
    const jsonText = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const parsed = JSON.parse(jsonText);
    return {
      summary: parsed.summary || "Good effort. That would help you communicate.",
      naturalAnswer: parsed.naturalAnswer || modelAnswer,
      completeAnswer: parsed.completeAnswer || completeAnswer,
      tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : []
    };
  } catch {
    return {
      summary: "Good effort. That would help you communicate.",
      naturalAnswer: modelAnswer,
      completeAnswer,
      tips: ["Keep it short and clear.", "Use the model phrase when you want a safer answer."]
    };
  }
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

