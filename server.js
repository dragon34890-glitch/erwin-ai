import express from "express";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.OPENROUTER_MODEL || "openrouter/auto";
const SITE_URL = process.env.SITE_URL || "http://localhost:3000";

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Terlalu banyak pesan. Tunggu sebentar lalu coba lagi." }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, configured: Boolean(OPENROUTER_API_KEY) });
});

app.post("/api/chat", chatLimiter, async (req, res) => {
  try {
    if (!OPENROUTER_API_KEY) {
      return res.status(503).json({ error: "Server belum dikonfigurasi oleh pemilik ERWIN AI." });
    }

    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
      return res.status(400).json({ error: "Format percakapan tidak valid." });
    }

    const cleanMessages = messages.map((m) => {
      if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") {
        throw new Error("Format pesan tidak valid.");
      }
      return { role: m.role, content: m.content.slice(0, 4000) };
    });

    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": SITE_URL,
        "X-Title": "ERWIN AI"
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: "Kamu adalah ERWIN AI, asisten yang ramah, jujur, aman, dan membantu. Jawab dalam bahasa pengguna. Jika tidak yakin, katakan terus terang." },
          ...cleanMessages
        ],
        temperature: 0.7,
        max_tokens: 700
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("OpenRouter error:", upstream.status, data?.error?.message || "unknown");
      return res.status(502).json({ error: "Layanan AI sedang bermasalah. Coba lagi nanti." });
    }

    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return res.status(502).json({ error: "AI belum memberikan jawaban. Coba lagi." });
    }
    res.json({ answer });
  } catch (error) {
    res.status(400).json({ error: error.message || "Permintaan tidak dapat diproses." });
  }
});

app.listen(PORT, () => console.log(`ERWIN AI berjalan di port ${PORT}`));