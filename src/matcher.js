import fg from "fast-glob";
import fs from "fs/promises";
import path from "path";
import Mustache from "mustache";

function pathToCandidates(dir, method, urlPath) {
  const segs = urlPath.split("/").filter(Boolean);
  const base = path.join(dir, ...segs);
  const exact = `${base}.${method.toLowerCase()}.json`;
  const dyn = path.join(dir, ...segs.slice(0, -1), "[id]." + method.toLowerCase() + ".json");
  const wild = path.join(dir, ...segs.slice(0, -1), "[...rest]." + method.toLowerCase() + ".json");
  return [exact, dyn, wild];
}

export async function findMockFile(dir, method, urlPath) {
  const candidates = pathToCandidates(dir, method, urlPath);
  
  for (const c of candidates) {
    try {
      await fs.access(c);
      return c;
    } catch {}
  }
  
  // try glob for nested wildcards like [...rest]
  const pattern = path.join(dir, "**", `*.${method.toLowerCase()}.json`).replace(/\\/g, "/");
  const files = await fg(pattern);
  
  // choose the most specific that matches segment lengths
  // simple heuristic for v1
  files.sort((a, b) => b.length - a.length);
  
  for (const f of files) {
    const rel = path.relative(dir, f);
    const parts = rel.split(path.sep);
    const route = "/" + parts.slice(0, -1).join("/");
    const cleanRoute = route.replace(/\[(\.\.\.)?[\w]+\]/g, "");
    
    // Only match if the URL path starts with the clean route and has the right number of segments
    if (urlPath.startsWith(cleanRoute)) {
      const urlSegments = urlPath.split("/").filter(Boolean);
      const routeSegments = route.split("/").filter(Boolean);
      
      // For wildcard routes, the URL should have at least as many segments as the route
      if (route.includes("[...")) {
        if (urlSegments.length >= routeSegments.length) {
          return f;
        }
      } else {
        // For exact routes, the URL should have exactly the same number of segments
        if (urlSegments.length === routeSegments.length) {
          return f;
        }
      }
    }
  }
  
  return null;
}

export function extractParams(mockPath, dir, urlPath) {
  const rel = path.relative(dir, mockPath);
  const routeParts = rel.split(path.sep);
  const urlParts = urlPath.split("/").filter(Boolean);
  const params = {};
  
  // Handle directory parts
  for (let i = 0; i < Math.min(routeParts.length - 1, urlParts.length); i++) {
    const rp = routeParts[i];
    if (rp.startsWith("[") && rp.endsWith("]")) {
      const name = rp.slice(1, -1);
      if (name.startsWith("...")) {
        params[name.slice(3)] = urlParts.slice(i).join("/");
        break;
      } else {
        params[name] = urlParts[i] || "";
      }
    }
  }
  
  // Handle filename part (last part)
  const filename = routeParts[routeParts.length - 1];
  
  // Handle wildcard in filename
  const wildcardMatch = filename.match(/^\[\.\.\.([^\]]+)\]\.([^.]+)\.json$/);
  if (wildcardMatch) {
    const paramName = wildcardMatch[1];
    const method = wildcardMatch[2];
    params[paramName] = urlParts.slice(routeParts.length - 1).join("/");
  }
  
  // Handle regular parameter in filename
  const filenameMatch = filename.match(/^\[([^\]]+)\]\.([^.]+)\.json$/);
  if (filenameMatch) {
    const paramName = filenameMatch[1];
    const method = filenameMatch[2];
    const urlIndex = routeParts.length - 1;
    if (urlParts[urlIndex]) {
      params[paramName] = urlParts[urlIndex];
    }
  }
  
  return params;
}

export async function renderMock(filePath, params, query) {
  const raw = await fs.readFile(filePath, "utf8");
  const tpl = Mustache.render(raw, { ...params, ...query });
  
  let parsed;
  try {
    parsed = JSON.parse(tpl);
  } catch {
    parsed = { body: JSON.parse("{}") }; // fallback
  }
  
  if (parsed && parsed.body === undefined) {
    // simple body-only case
    return { status: 200, headers: {}, delay: 0, body: parsed };
  }
  
  return {
    status: parsed.status ?? 200,
    headers: parsed.headers ?? {},
    delay: parsed.delay ?? 0,
    body: parsed.body ?? {}
  };
}
