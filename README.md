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
   Optional: GROQ_MODEL (default llama-3.3-70b-versatile), GROQ_VISION_MODEL (default qwen/qwen3.8-27b, used for handwritten photos).
4. Deploy. If you add the key after deploying, redeploy once so the function sees it.
5. The endpoint is public. Groq's free tier has its own rate limits, which also caps your spend at zero.

If photo marking stops working one day, the vision model was probably retired (Groq marks it preview).
Set GROQ_VISION_MODEL to the current vision model listed at console.groq.com/docs/vision.
