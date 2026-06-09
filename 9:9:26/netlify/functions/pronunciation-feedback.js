const OPENAI_TRANSCRIPTION_MODEL = process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe";
const OPENAI_FEEDBACK_MODEL = process.env.OPENAI_FEEDBACK_MODEL || "gpt-5-mini";

const headers = {
  "Content-Type": "application/json"
};

exports.handler = async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers };
  }

  if (event.httpMethod !== "POST") {
    return json(405, { error: "Use POST for pronunciation feedback." });
  }

  if (!process.env.OPENAI_API_KEY) {
    return json(500, { error: "OPENAI_API_KEY is not set in Netlify environment variables." });
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const { audioBase64, mimeType = "audio/webm", targetText = "", browserTranscript = "", moduleTitle = "" } = body;

    if (!audioBase64 || !targetText) {
      return json(400, { error: "Missing audioBase64 or targetText." });
    }

    const audioBuffer = Buffer.from(audioBase64, "base64");
    const transcript = await transcribeAudio(audioBuffer, mimeType, targetText);
    const feedback = await createPronunciationFeedback({
      targetText,
      transcript,
      browserTranscript,
      moduleTitle
    });

    return json(200, {
      ...feedback,
      transcript,
      targetText
    });
  } catch (error) {
    return json(500, {
      error: "Pronunciation feedback failed.",
      details: error.message
    });
  }
};

async function transcribeAudio(audioBuffer, mimeType, targetText) {
  const form = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType });
  form.append("file", blob, "student-recording.webm");
  form.append("model", OPENAI_TRANSCRIPTION_MODEL);
  form.append("response_format", "json");
  form.append("prompt", `The learner is practicing Latin American Spanish. Expected phrase: ${targetText}`);

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: form
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || "Audio transcription request failed.");
  }

  return data.text || "";
}

async function createPronunciationFeedback({ targetText, transcript, browserTranscript, moduleTitle }) {
  const prompt = `
You are a warm Spanish pronunciation coach for adult English-speaking learners.
The student is practicing practical travel Spanish for Latin America.

Module: ${moduleTitle || "Travel Spanish"}
Target phrase: ${targetText}
AI transcript of student's audio: ${transcript || "(empty)"}
Browser transcript, if available: ${browserTranscript || "(none)"}

Return only valid JSON with this shape:
{
  "score": number from 0 to 100,
  "encouragement": "one short encouraging sentence",
  "correction": "the most natural target phrase or a corrected version",
  "practiceWords": ["up to 5 Spanish words or chunks"],
  "tips": ["2 or 3 short, specific pronunciation or clarity tips"],
  "understood": true or false
}

Grade for understandable travel communication, not perfection. Mention missing or unclear words. Keep feedback kind, adult, and practical.
`;

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_FEEDBACK_MODEL,
      input: prompt,
      max_output_tokens: 700
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || "AI feedback request failed.");
  }

  const text = extractResponseText(data);
  return parseFeedbackJson(text, targetText);
}

function extractResponseText(data) {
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

function parseFeedbackJson(text, targetText) {
  try {
    const jsonText = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const parsed = JSON.parse(jsonText);
    return {
      score: clampScore(parsed.score),
      encouragement: parsed.encouragement || "Good effort. This is how fluency grows.",
      correction: parsed.correction || targetText,
      practiceWords: Array.isArray(parsed.practiceWords) ? parsed.practiceWords.slice(0, 5) : [],
      tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [],
      understood: Boolean(parsed.understood)
    };
  } catch {
    return {
      score: 60,
      encouragement: "Good effort. Try the phrase once more, a little slower.",
      correction: targetText,
      practiceWords: [],
      tips: ["Listen to the model again.", "Record once more at a natural but calm speed."],
      understood: true
    };
  }
}

function clampScore(score) {
  const number = Number(score);
  if (!Number.isFinite(number)) return 60;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function json(statusCode, body) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(body)
  };
}

