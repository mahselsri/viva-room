# Viva Room on Vercel (Groq)

Files
- index.html          the app (static)
- claude-shim.js      browser adapter: calls /api/claude, uses the browser's speech recognition
- api/claude.js       serverless function that calls the Groq API (your key stays on the server)
- vercel.json         lets the function run up to 60 seconds

Deploy
1. Put this folder in a GitHub repo (or use the Vercel CLI: `npm i -g vercel`, then `vercel` inside this folder).
2. On vercel.com choose Add New, then Project, import the repo. Framework preset: Other. Leave build and output settings empty.
3. Before the first deploy open Environment Variables and add GROQ_API_KEY (from console.groq.com/keys).
4. Deploy. If you add or change a variable after deploying, redeploy once so the function sees it.

Models
- Text (questions, marking, fix sheet): openai/gpt-oss-120b. Change it with GROQ_MODEL.
- Photos of handwritten answers: OFF by default, because gpt-oss cannot read images.
  To switch them on, set GROQ_VISION_MODEL to a vision model your Groq key can use
  (see console.groq.com/docs/vision), then redeploy. The photo button appears by itself.

Troubleshooting
- A 404 or 400 from Groq usually means the model ID is not available to your key.
  Vercel, Logs shows "groq status ... model ..." with Groq's own message.
- The endpoint is public. Groq's free tier has its own rate limits.
