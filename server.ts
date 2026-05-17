import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import mpesaRouter from "./server/mpesa.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  app.use(express.json()); // Enable JSON body parsing
  const PORT = 3000;

  // --- API Routes ---
  app.use("/api/mpesa", mpesaRouter);

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Proxy endpoint to bypass CORS for Firebase Storage
  app.get("/api/proxy-file", async (req, res) => {
    const { url } = req.query;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: "Missing or invalid URL parameter" });
    }

    try {
      const headers: Record<string, string> = {};
      const apiKey = req.headers['x-goog-api-key'];
      if (apiKey && typeof apiKey === 'string') {
        headers['x-goog-api-key'] = apiKey;
      }

      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.statusText}`);
      }
      
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      
      const contentType = response.headers.get("content-type") || "application/octet-stream";
      res.setHeader("Content-Type", contentType);
      res.send(buffer);
    } catch (error) {
      console.error("Proxy error:", error);
      res.status(500).json({ error: "Failed to fetch file" });
    }
  });

  // URL Validation Endpoint to check for 404s and extract featured image
  app.post("/api/validate-url", async (req, res) => {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ valid: false, error: "Missing or invalid URL parameter" });
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

      const response = await fetch(url, { 
        method: 'GET', 
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);

      if (response.ok || response.status === 403 || response.status === 405) {
        let imageUrl = null;
        try {
          const html = await response.text();
          const ogImageMatch = html.match(/<meta\s+(?:property|name)=["']og:image["']\s+content=["']([^"']+)["']/i) || 
                               html.match(/<meta\s+content=["']([^"']+)["']\s+(?:property|name)=["']og:image["']/i);
          imageUrl = ogImageMatch ? ogImageMatch[1] : null;
          
          if (!imageUrl) {
             const twImageMatch = html.match(/<meta\s+(?:property|name)=["']twitter:image["']\s+content=["']([^"']+)["']/i) || 
                                  html.match(/<meta\s+content=["']([^"']+)["']\s+(?:property|name)=["']twitter:image["']/i);
             imageUrl = twImageMatch ? twImageMatch[1] : null;
          }
        } catch (e) {
          console.error("Failed to parse HTML for image:", e);
        }

        res.json({ valid: true, imageUrl });
      } else {
        res.json({ valid: false, status: response.status });
      }
    } catch (error) {
      console.error("URL validation error:", error);
      res.json({ valid: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  // --- Secure Gemini API Proxy ---
  app.use("/api/gemini", async (req, res) => {
    try {
      // The frontend SDK will send requests to /api/gemini/v1alpha/models/...
      // the req.url will be /v1alpha/models/... because of app.use
      const targetUrl = `https://generativelanguage.googleapis.com${req.url}`;
      
      const headers: Record<string, string> = {
        "x-goog-api-key": process.env.GEMINI_API_KEY || ""
      };
      
      if (req.headers["content-type"]) {
        headers["content-type"] = req.headers["content-type"] as string;
      }
      
      const fetchOptions: RequestInit = {
        method: req.method,
        headers,
        body: req.method !== "GET" && req.method !== "HEAD" ? JSON.stringify(req.body) : undefined
      };

      const response = await fetch(targetUrl, fetchOptions);
      
      res.status(response.status);
      response.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });

      if (!response.body) {
        return res.end();
      }

      // Stream the response back to the client
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(value);
      }
      res.end();
    } catch (error) {
      console.error("Gemini proxy error:", error);
      res.status(500).json({ error: "Proxy failed" });
    }
  });

  // --- Vite Middleware (Dev) or Static Files (Prod) ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production: Serve static files from dist
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*all", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
