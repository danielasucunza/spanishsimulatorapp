const MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const ALLOWED_VOICES = new Set(["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse", "marin", "cedar"]);

exports.handler = async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Use POST for voice previews." });
  }

  if (!process.env.OPENAI_API_KEY) {
    return json(500, { error: "OPENAI_API_KEY is not set." });
  }

  try {
    const { voice = "cedar", text = "" } = JSON.parse(event.body || "{}");
    const selectedVoice = ALLOWED_VOICES.has(voice) ? voice : "cedar";
    const input = String(text || "")
      .replace(/\s+/g, " ")
      .slice(0, 900)
      .trim();

    if (!input) {
      return json(400, { error: "Missing preview text." });
    }

    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: MODEL,
        voice: selectedVoice,
        input,
        instructions: "Speak in natural neutral Latin American Spanish for adult English-speaking learners. Use a warm adult voice, clear pronunciation, calm travel-conversation pacing, and natural sentence rhythm. Do not sound theatrical, robotic, childish, scary, or overly formal. If the text is a short phrase, say only the phrase naturally.",
        response_format: "mp3"
      })
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(error);
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store"
      },
      body: Buffer.from(arrayBuffer).toString("base64"),
      isBase64Encoded: true
    };
  } catch (error) {
    return json(500, { error: "Voice preview failed.", details: error.message });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}
