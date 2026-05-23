const http = require("http");
const fs = require("fs");
const path = require("path");

loadEnvFile(path.join(__dirname, ".env"));

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";
const root = __dirname;
const deepSeekUrl = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions";
const deepSeekModel = process.env.DEEPSEEK_MODEL || "deepseek-chat";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/healthz") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && req.url === "/api/ask") {
      await handleAsk(req, res);
      return;
    }

    if (req.method === "POST" && req.url === "/api/feedback") {
      await handleFeedback(req, res);
      return;
    }

    if (req.method === "GET") {
      serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(port, host, () => {
  const shownHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  console.log(`百宝袋已启动：http://${shownHost}:${port}`);
});

async function handleAsk(req, res) {
  const body = await readJson(req);
  const apiKey = String(body.apiKey || process.env.DEEPSEEK_API_KEY || "").trim();
  if (!apiKey) {
    sendJson(res, 500, {
      error: "请先在档案里填写你自己的 DeepSeek API Key。",
    });
    return;
  }

  const question = String(body.question || "").trim();
  if (!question) {
    sendJson(res, 400, { error: "问题不能为空。" });
    return;
  }

  const model = process.env.DEEPSEEK_MODEL || body.model || deepSeekModel;
  const response = await fetch(deepSeekUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: body.system || defaultSystemPrompt() },
        {
          role: "user",
          content: JSON.stringify(
            {
              profile: body.profile || {},
              question,
            },
            null,
            2,
          ),
        },
      ],
      temperature: 0.6,
      stream: false,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    sendJson(res, response.status, {
      error: data.error?.message || "DeepSeek 接口调用失败。",
    });
    return;
  }

  sendJson(res, 200, {
    engine: `DeepSeek AI (${model})`,
    answer: data.choices?.[0]?.message?.content || "",
  });
}

async function handleFeedback(req, res) {
  const body = await readJson(req);
  const line = JSON.stringify({ ...body, receivedAt: new Date().toISOString() }) + "\n";
  fs.appendFile(path.join(root, "feedback.jsonl"), line, () => {});
  sendJson(res, 200, { ok: true });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${host}:${port}`).pathname);
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  const requested = safePath === "/" ? "/index.html" : safePath;
  const filePath = path.join(root, requested);

  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const type = mimeTypes[path.extname(filePath)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(content);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error("请求内容太大。"));
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("JSON 格式不正确。"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function defaultSystemPrompt() {
  return "你是一个给普通人排忧解难的顾问。回答必须用大白话，输出【是什么】【为什么】【怎么做】【一句话】。";
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;

    const index = trimmed.indexOf("=");
    if (index === -1) return;

    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    value = value.replace(/^["']|["']$/g, "");

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}
