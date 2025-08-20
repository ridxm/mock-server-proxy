import express from "express";
import morgan from "morgan";
import fetch from "node-fetch";
import path from "path";
import fs from "fs/promises";
import chokidar from "chokidar";
import { findMockFile, extractParams, renderMock } from "./matcher.js";
import { writeMock } from "./recorder.js";

export function startServer(opts) {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use(morgan(opts.verbose ? "dev" : "tiny"));

  // per-folder defaults
  async function readFolderConfig(filePath) {
    try {
      const folder = path.dirname(filePath);
      const cfgPath = path.join(folder, "_config.json");
      const txt = await fs.readFile(cfgPath, "utf8");
      return JSON.parse(txt);
    } catch {
      return {};
    }
  }

  app.all("*", async (req, res) => {
    const urlPath = req.path;
    const method = req.method;
    const mockFile = await findMockFile(opts.dir, method, urlPath);

    if (mockFile) {
      if (opts.verbose) {
        console.log(`Mock: ${method} ${urlPath} → ${mockFile}`);
      }
      
      const params = extractParams(mockFile, opts.dir, urlPath);
      const cfg = await readFolderConfig(mockFile);
      const mock = await renderMock(mockFile, params, req.query);
      const delay = (mock.delay ?? 0) + (opts.latency ?? 0) + (cfg.latency ?? 0);
      
      if (delay) {
        if (opts.verbose) {
          console.log(`Delay: ${delay}ms`);
        }
        await new Promise(r => setTimeout(r, delay));
      }
      
      Object.entries({ ...(cfg.headers || {}), ...(mock.headers || {}) }).forEach(([k, v]) => res.setHeader(k, v));
      res.status(mock.status).json(mock.body);
      return;
    }

    if (!opts.proxy) {
      res.status(404).json({ 
        error: "no mock, no proxy", 
        path: urlPath, 
        method,
        message: "Create a mock file or set --proxy to forward requests"
      });
      return;
    }

    try {
      if (opts.verbose) {
        console.log(`Proxy: ${method} ${urlPath} → ${opts.proxy}`);
      }
      
      const target = new URL(req.originalUrl, opts.proxy);
      const proxyRes = await fetch(target, {
        method,
        headers: { 
          ...req.headers, 
          host: new URL(opts.proxy).host,
          'user-agent': 'json-mock-server/0.1.0'
        },
        body: ["GET", "HEAD"].includes(method) ? undefined : JSON.stringify(req.body)
      });
      
      const contentType = proxyRes.headers.get("content-type") || "";
      const isJson = contentType.includes("application/json");
      const data = isJson ? await proxyRes.json() : await proxyRes.text();
      
      res.status(proxyRes.status);
      proxyRes.headers.forEach((v, k) => res.setHeader(k, v));
      res.send(isJson ? JSON.stringify(data) : data);

      if (opts.record && isJson && proxyRes.ok) {
        const recordedFile = await writeMock(opts.dir, method, urlPath, data);
        if (opts.verbose) {
          console.log(`Recorded: ${recordedFile}`);
        }
      }
    } catch (e) {
      console.error(`Proxy failed: ${e.message}`);
      res.status(502).json({ error: "proxy failed", message: String(e) });
    }
  });

  const server = app.listen(opts.port, () => {
    console.log(`json-mock-server running on http://localhost:${opts.port}`);
    console.log(`Mocks: ${opts.dir}`);
    console.log(`Proxy: ${opts.proxy || "disabled"}`);
    if (opts.record) console.log(`Record mode: enabled`);
    if (opts.latency) console.log(`Global latency: ${opts.latency}ms`);
    if (opts.watch) console.log(`File watching: enabled`);
    console.log(`Logs: ${opts.verbose ? "verbose" : "minimal"}`);
    console.log("");
  });

  // File watching for hot reload
  if (opts.watch) {
    const watcher = chokidar.watch(opts.dir, {
      ignored: /(^|[\/\\])\../, // ignore dotfiles
      persistent: true
    });

    watcher.on('change', (filePath) => {
      if (opts.verbose) {
        console.log(`File changed: ${filePath}`);
      }
    });

    watcher.on('error', error => {
      console.error(`Watcher error: ${error}`);
    });
  }

  return server;
}
