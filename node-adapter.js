import { Readable } from "node:stream";
import worker from "./worker.js";

const HOP_BY_HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
];

const RESPONSE_HEADERS_TO_SKIP = new Set([
  ...HOP_BY_HOP_HEADERS,
  "content-encoding",
  "content-length"
]);

export async function handleNodeRequest(req, res) {
  try {
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
    const protocol = req.headers["x-forwarded-proto"] || "http";
    const requestUrl = new URL(req.url || "/", `${protocol}://${host}`);
    const originalPath = requestUrl.searchParams.get("__po_path");

    if (originalPath !== null) {
      requestUrl.pathname = originalPath.startsWith("/") ? originalPath : `/${originalPath}`;
      const query = new URLSearchParams();
      let skippedPath = false;
      for (const [key, value] of requestUrl.searchParams) {
        if (key === "__po_path" && !skippedPath) {
          skippedPath = true;
        } else {
          query.append(key, value);
        }
      }
      requestUrl.search = query.toString();
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) {
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
    }
    for (const name of HOP_BY_HOP_HEADERS) {
      headers.delete(name);
    }

    const method = req.method || "GET";
    const requestInit = { method, headers };
    if (method !== "GET" && method !== "HEAD") {
      requestInit.body = Readable.toWeb(req);
      requestInit.duplex = "half";
    }

    const response = await worker.fetch(new Request(requestUrl, requestInit));
    res.statusCode = response.status;
    if (response.statusText) {
      res.statusMessage = response.statusText;
    }
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie" && !RESPONSE_HEADERS_TO_SKIP.has(name)) {
        res.setHeader(name, value);
      }
    });
    const cookies = response.headers.getSetCookie?.() ?? [];
    if (cookies.length > 0) {
      res.setHeader("set-cookie", cookies);
    }

    if (response.body) {
      Readable.fromWeb(response.body).pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    console.error("Request handler failed:", error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("content-type", "text/plain; charset=utf-8");
    }
    res.end("Internal server error");
  }
}
