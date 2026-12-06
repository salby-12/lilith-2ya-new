"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const fs = require("node:fs");
const path = require("node:path");
const kickAuth = require("./netlify/functions/kick-auth");

const app = express();
const PORT = process.env.PORT || 3000;
const infoUrls = fs.readFileSync(path.join(__dirname, "info1.txt"), "utf8")
  .split(/\r?\n/)
  .flatMap(function (line) { return line.match(/https?:\/\/[^\s"'<>]+/g) || []; })
  .map(function (value) {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/{2,}/g, "/");
    return url;
  });

function infoEndpoint(predicate) {
  const endpoint = infoUrls.find(predicate);
  if (!endpoint) throw new Error("A required API endpoint is missing from info1.txt.");
  return endpoint.toString();
}

const RESOURCES = {
  botrix: infoEndpoint(function (url) { return url.hostname === "botrix.live" && url.pathname === "/api/public/leaderboard"; }),
  channel: infoEndpoint(function (url) { return url.hostname === "kick.com" && url.pathname === "/api/v2/channels/lilith_2ya/info"; }),
  gifts: "https://web.kick.com/api/v1/kicks/gifts",
  "chat-settings": "https://web.kick.com/api/v1/channels/63886995/chat/settings",
  livestream: "https://web.kick.com/api/v1/channels/lilith_2ya/livestream",
  subscriptions: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/subscriptions/leaderboard"); }),
  kicks: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/kicks/63886995/leaderboard"); }),
  videos: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/channels/63886995/videos"); }),
  clips: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/channels/63886995/clips"); }),
  categories: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/recent-categories"); }),
  prediction: infoEndpoint(function (url) { return url.hostname === "kick.com" && url.pathname.endsWith("/predictions/latest"); }),
  chat: infoEndpoint(function (url) { return url.hostname === "web.kick.com" && url.pathname.endsWith("/chat/63886995/history"); }),
  discord: infoEndpoint(function (url) { return url.hostname === "discord.com" && url.pathname === "/api/v9/invites/a4mNMBC2PA"; })
};
const EMOTES_URL = infoEndpoint(function (url) { return url.hostname === "kick.com" && url.pathname === "/emotes/lilith_2ya"; });
const NO_CACHE = new Set(["chat", "channel"]);

app.use(cors());

app.all("/api/channel-data", async function (req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const resource = req.query.resource;
  const url = RESOURCES[resource];
  if (!url) {
    return res.status(400).json({ ok: false, error: "Unknown resource" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(function () { controller.abort(); }, 9000);
  res.set("Cache-Control", NO_CACHE.has(resource)
    ? "no-store"
    : "public, max-age=30, stale-while-revalidate=60");
  res.set("X-Content-Type-Options", "nosniff");

  try {
    const upstream = await fetch(url, {
      headers: {
        Accept: "application/json, text/plain, */*",
        Referer: "https://kick.com/",
        "User-Agent": "Mozilla/5.0 (compatible; Lilith-2ya-community-site/1.0)"
      },
      signal: controller.signal
    });
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        error: `Upstream request failed (${upstream.status})`,
        resource
      });
    }

    const body = await upstream.text();
    if (!body.trim()) {
      return res.status(502).json({
        ok: false,
        error: "Upstream returned an empty response",
        resource
      });
    }

    let data;
    try {
      data = JSON.parse(body);
    } catch (error) {
      return res.status(502).json({
        ok: false,
        error: "Upstream returned invalid JSON",
        resource
      });
    }
    if (data === null || (typeof data !== "object" && !Array.isArray(data))) {
      return res.status(502).json({
        ok: false,
        error: "Upstream returned an unexpected response",
        resource
      });
    }

    const empty = Array.isArray(data) ? data.length === 0 : Object.keys(data).length === 0;
    return res.json({ ok: true, source: "upstream", resource, data, empty });
  } catch (error) {
    const message = error && error.name === "AbortError"
      ? "Upstream request timed out"
      : "Upstream request unavailable";
    return res.status(502).json({ ok: false, error: message, resource });
  } finally {
    clearTimeout(timeout);
  }
});

app.get("/api/channel-emotes", async function (req, res) {
  const controller = new AbortController();
  const timeout = setTimeout(function () { controller.abort(); }, 9000);
  try {
    const upstream = await fetch(EMOTES_URL, {
      headers: {
        Accept: "text/html",
        "User-Agent": "Mozilla/5.0 (compatible; Lilith-2ya-community-site/1.0)"
      },
      signal: controller.signal
    });
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        error: `Kick emote request failed (${upstream.status})`
      });
    }
    return res.json({ ok: true, html: await upstream.text() });
  } catch (error) {
    const message = error && error.name === "AbortError"
      ? "Kick emote request timed out"
      : "Kick emote request unavailable";
    return res.status(502).json({ ok: false, error: message });
  } finally {
    clearTimeout(timeout);
  }
});

app.all(["/api/kick-auth", "/api/kick-auth/callback"], function (req, res, next) {
  const event = {
    httpMethod: req.method,
    headers: req.headers,
    queryStringParameters: req.query
  };

  kickAuth.handler(event).then(function (result) {
    if (result.headers) res.set(result.headers);
    const cookies = result.multiValueHeaders && result.multiValueHeaders["Set-Cookie"];
    if (cookies) res.setHeader("Set-Cookie", cookies);
    res.status(result.statusCode || 500);
    if (result.body === null || result.body === undefined) return res.end();
    return res.send(result.body);
  }).catch(next);
});

app.use(function (req, res, next) {
  const path = req.path.toLowerCase();
  if (
    path === "/server.js" ||
    path === "/package.json" ||
    path === "/package-lock.json" ||
    path.startsWith("/netlify/") ||
    path.startsWith("/node_modules/")
  ) {
    return res.sendStatus(404);
  }
  return next();
});

app.use(express.static(__dirname, { dotfiles: "deny" }));

app.use(function (error, req, res, next) {
  console.error("Request failed.", error);
  if (res.headersSent) return next(error);
  return res.status(500).json({ ok: false, error: "Internal server error" });
});

app.listen(PORT, "0.0.0.0", function () {
  console.log(`Lilith web server listening on 0.0.0.0:${PORT}`);
});
