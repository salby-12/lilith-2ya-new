(function () {
  "use strict";

  const config = window.LILITH_CONFIG;
  const firebaseConfig = window.LILITH_FIREBASE_CONFIG;
  const numberFormat = new Intl.NumberFormat("ar");
  let leaderboard = config.fallbacks.botrix.slice();
  let chatMessages = [];
  let firebaseStatsLoaded = false;
  let firebaseStatsData = null;
  let firebaseLeaderboardLoaded = false;
  let botrixLeaderboardLoaded = false;
  let firebaseChatLoaded = false;
  let chatSettingsPromise = null;
  let kickUser = null;
  const profilePicturesByUsername = Object.create(null);
  let infoBaseline = window.LILITH_INFO_FALLBACK && typeof window.LILITH_INFO_FALLBACK === "object"
    ? window.LILITH_INFO_FALLBACK
    : {};
  let infoBaselinePromise = null;
  let contentData = {};
  let publicContentData = {};
  let firebaseContentData = {};
  let firebaseEmotesData = null;
  let webEmotesData = null;
  const leaderboardSortKeys = ["xp", "points", "watchtime", "level"];
  const RANK_HISTORY_KEY = "lilith_2ya_rank_history";
  let rankHistory = readRankHistory();
  let rankMovements = {};

  function initializeRealtimeDatabase() {
    if (!window.validateFirebaseConfig(firebaseConfig)) {
      console.error("Firebase configuration is incomplete or invalid.");
      return null;
    }
    if (!window.firebase || typeof window.firebase.database !== "function") {
      console.error("Firebase Realtime Database SDK failed to load.");
      return null;
    }

    try {
      const app = window.firebase.apps.length
        ? window.firebase.app()
        : window.firebase.initializeApp(firebaseConfig);
      return app.database();
    } catch (error) {
      console.error("Firebase Realtime Database initialization failed.", error);
      return null;
    }
  }

  window.LILITH_DATABASE = initializeRealtimeDatabase();
  const database = window.LILITH_DATABASE;
  const DATABASE_ROOT = "lilith_2ya/";

  function ref(path) {
    if (!database) throw new Error("Realtime Database is not initialized.");
    return database.ref(DATABASE_ROOT + path);
  }

  function onValue(reference, callback, onError) {
    return reference.on("value", callback, onError);
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function initSakuraCanvas() {
    const canvas = byId("sakura-canvas");
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let particles = [];
    let pointer = { x: -1000, y: -1000 };
    let frame = 0;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = width < 640 ? 24 : 52;
      particles = Array.from({ length: count }, function (_, index) {
        return {
          sparkle: index % 5 === 0,
          x: Math.random() * width,
          y: Math.random() * height,
          size: index % 5 === 0 ? Math.random() * 1.5 + 1 : Math.random() * 4 + 3,
          speed: Math.random() * 0.55 + 0.3,
          drift: (Math.random() - 0.5) * 0.35,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.012,
          alpha: Math.random() * 0.4 + 0.18
        };
      });
      if (motionPreference.matches) context.clearRect(0, 0, width, height);
    }

    function animate() {
      frame = 0;
      if (motionPreference.matches || document.hidden) return;
      context.clearRect(0, 0, width, height);
      particles.forEach(function (particle) {
        particle.y += particle.speed;
        particle.x += particle.drift + Math.sin(particle.angle) * 0.16;
        particle.angle += particle.spin;

        const deltaX = particle.x - pointer.x;
        const deltaY = particle.y - pointer.y;
        const distanceSquared = deltaX * deltaX + deltaY * deltaY;
        if (distanceSquared < 8100 && distanceSquared > 0) {
          const distance = Math.sqrt(distanceSquared);
          particle.x += deltaX / distance;
          particle.y += deltaY / distance;
        }

        if (particle.y > height + 12) {
          particle.y = -12;
          particle.x = Math.random() * width;
        }
        if (particle.x > width + 12) particle.x = -12;
        if (particle.x < -12) particle.x = width + 12;

        context.globalAlpha = particle.alpha;
        context.fillStyle = particle.sparkle ? "#ffd9ec" : (particle.angle % 2 < 1 ? "#ff79b9" : "#ffb0d2");
        context.beginPath();
        if (particle.sparkle) {
          context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        } else {
          context.save();
          context.translate(particle.x, particle.y);
          context.rotate(particle.angle);
          context.moveTo(0, -particle.size);
          context.bezierCurveTo(particle.size, -particle.size, particle.size, particle.size, 0, particle.size * 1.2);
          context.bezierCurveTo(-particle.size, particle.size, -particle.size, -particle.size, 0, -particle.size);
          context.restore();
        }
        context.fill();
      });
      context.globalAlpha = 1;
      frame = window.requestAnimationFrame(animate);
    }

    function stop() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      context.clearRect(0, 0, width, height);
    }

    function start() {
      if (!motionPreference.matches && !document.hidden && !frame) {
        frame = window.requestAnimationFrame(animate);
      }
    }

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", function (event) {
      pointer = { x: event.clientX, y: event.clientY };
    }, { passive: true });
    window.addEventListener("pointerleave", function () {
      pointer = { x: -1000, y: -1000 };
    }, { passive: true });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop();
      else start();
    });
    if (typeof motionPreference.addEventListener === "function") {
      motionPreference.addEventListener("change", function () {
        if (motionPreference.matches) stop();
        else start();
      });
    } else if (typeof motionPreference.addListener === "function") {
      motionPreference.addListener(function () {
        if (motionPreference.matches) stop();
        else start();
      });
    }
    resize();
    start();
  }

  function updateMoroccoSchedule() {
    const clock = byId("morocco-clock");
    if (!clock) return;
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Casablanca",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(now);
    const timeParts = {};
    parts.forEach(function (part) {
      if (part.type !== "literal") timeParts[part.type] = Number(part.value);
    });
    clock.textContent = [timeParts.hour, timeParts.minute, timeParts.second]
      .map(function (value) { return String(value).padStart(2, "0"); }).join(":");
  }

  function setText(id, value) {
    const node = byId(id);
    if (node) node.textContent = value;
  }

  function formatNumber(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numberFormat.format(numeric) : "—";
  }

  function firstDefined() {
    for (let index = 0; index < arguments.length; index += 1) {
      const value = arguments[index];
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return null;
  }

  function safeProfilePicture(value) {
    if (typeof value !== "string") return "";
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function profilePictureFor(item, username) {
    const user = item && (item.user || item.user_info) || {};
    const picture = firstDefined(
      item && item.profile_picture,
      item && item.profilePicture,
      item && item.profile_pic,
      item && item.avatar_url,
      item && item.avatar,
      user.profile_picture,
      user.profilePicture,
      user.profile_pic,
      user.avatar_url,
      user.avatar
    );
    const direct = typeof picture === "string" ? picture : firstDefined(picture && picture.src, picture && picture.url);
    const key = String(username || item && (item.username || item.name) || "").trim().toLowerCase();
    return safeProfilePicture(direct) || profilePicturesByUsername[key] || "";
  }

  function fillAvatar(container, username, imageUrl) {
    const initials = document.createElement("span");
    initials.className = "avatar-initials";
    initials.textContent = String(username || "?").slice(0, 1).toUpperCase();
    container.replaceChildren(initials);
    const source = safeProfilePicture(imageUrl);
    if (!source) return;
    const image = document.createElement("img");
    image.className = "avatar-image";
    image.src = source;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.onload = function () { initials.hidden = true; };
    image.onerror = function () { image.remove(); };
    container.appendChild(image);
  }

  function createUserAvatar(username, imageUrl, className) {
    const avatar = document.createElement("span");
    avatar.className = className;
    fillAvatar(avatar, username, imageUrl);
    return avatar;
  }

  function cleanAuthQuery() {
    const url = new URL(window.location.href);
    ["auth", "reason", "username", "sync"].forEach(function (key) { url.searchParams.delete(key); });
    if (url.href !== window.location.href) {
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }

  function configureAuthLinks() {
    if (!config.auth) return;
    const returnTo = window.location.origin + "/";
    const login = new URL(config.auth.loginEndpoint, window.location.origin);
    login.searchParams.set("returnTo", returnTo);
    byId("kick-sign-in").href = login.toString();
    const logout = new URL(config.auth.logoutEndpoint, window.location.origin);
    logout.searchParams.set("returnTo", returnTo);
    byId("kick-sign-out").href = logout.toString();
  }

  async function loadKickUser() {
    cleanAuthQuery();
    if (!config.auth || !config.auth.currentUserEndpoint) return;
    try {
      const response = await fetch(config.auth.currentUserEndpoint, {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store"
      });
      const payload = await response.json();
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || "Could not load the signed-in Kick profile.");
      }

      kickUser = payload.loggedIn && payload.user ? payload.user : null;
      const signIn = byId("kick-sign-in");
      const account = byId("kick-account");
      if (kickUser) {
        const picture = safeProfilePicture(firstDefined(kickUser.profile_picture, kickUser.profile_pic));
        const key = String(kickUser.username || "").trim().toLowerCase();
        if (key && picture) profilePicturesByUsername[key] = picture;
        fillAvatar(byId("kick-profile-avatar"), kickUser.username, picture);
        byId("kick-profile-name").textContent = kickUser.username || "Kick user";
        byId("kick-profile-id").textContent = kickUser.user_id ? "Kick ID · " + kickUser.user_id : "Kick account";
        account.hidden = false;
        signIn.hidden = true;
      } else {
        account.hidden = true;
        signIn.hidden = false;
      }
      renderLeaderboard();
      renderChat();
      renderResolvedContent();
    } catch (error) {
      console.warn("Kick sign-in profile is unavailable.", error);
    }
  }

  function readRankHistory() {
    try {
      const saved = window.sessionStorage.getItem(RANK_HISTORY_KEY);
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      console.warn("Could not read the previous leaderboard ranks.", error);
      return {};
    }
  }

  function sortedLeaderboard(entries, sortKey) {
    return entries.slice().sort(function (left, right) {
      const difference = (Number(right[sortKey]) || 0) - (Number(left[sortKey]) || 0);
      return difference || String(left.name || "").localeCompare(String(right.name || ""));
    });
  }

  function setLeaderboard(entries) {
    leaderboard = entries;
    const nextHistory = {};
    const nextMovements = {};
    leaderboardSortKeys.forEach(function (sortKey) {
      const ranked = sortedLeaderboard(entries, sortKey);
      const previous = rankHistory[sortKey] || {};
      const current = {};
      ranked.forEach(function (entry, index) {
        const key = String(entry.name || "").trim().toLowerCase();
        if (!key) return;
        const currentRank = index + 1;
        current[key] = currentRank;
        const previousRank = Number(previous[key]);
        if (Number.isFinite(previousRank) && previousRank !== currentRank) {
          if (!nextMovements[sortKey]) nextMovements[sortKey] = {};
          nextMovements[sortKey][key] = {
            direction: currentRank < previousRank ? "up" : "down",
            distance: Math.abs(previousRank - currentRank),
            previousRank: previousRank,
            currentRank: currentRank
          };
        }
      });
      nextHistory[sortKey] = current;
    });
    rankHistory = nextHistory;
    rankMovements = nextMovements;
    try {
      window.sessionStorage.setItem(RANK_HISTORY_KEY, JSON.stringify(rankHistory));
    } catch (error) {
      console.warn("Could not save the current leaderboard ranks for this session.", error);
    }
  }

  function asList(data, depth) {
    const level = depth || 0;
    if (level > 4) return [];
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") return [];
    if (typeof data.content === "string" && data.sender && typeof data.sender === "object") return [data];
    for (const key of ["data", "items", "results", "videos", "clips", "categories", "messages", "leaderboard", "gifts", "kicks_gifts_lifetime", "outcomes"]) {
      if (Array.isArray(data[key])) return data[key];
      if (data[key] && typeof data[key] === "object") {
        const nested = asList(data[key], level + 1);
        if (nested.length) return nested;
      }
    }
    return Object.keys(data).map(function (key) {
      const value = data[key];
      return value && typeof value === "object" ? Object.assign({ id: key }, value) : value;
    }).filter(function (value) { return value !== undefined && value !== null; });
  }

  function leaderboardEntries(data) {
    const list = asList(data);
    if (list.length) return list;
    if (!data || typeof data !== "object" || Array.isArray(data)) return [];
    return Object.keys(data).map(function (name) {
      const entry = data[name];
      return entry && typeof entry === "object"
        ? Object.assign({ name: name }, entry)
        : null;
    }).filter(Boolean);
  }

  function databaseError(resource, error) {
    const code = error && error.code ? " (" + error.code + ")" : "";
    console.warn("Realtime Database " + resource + " request failed" + code + "; keeping fallback data.", error);
  }

  async function fetchResource(resource) {
    const publicUrl = config.publicDataEndpoints && config.publicDataEndpoints[resource];
    const endpoint = publicUrl || config.channelDataEndpoint;
    if (!endpoint) throw new Error("Data source is not configured for " + resource + ".");
    const url = new URL(endpoint, window.location.origin);
    if (!publicUrl) url.searchParams.set("resource", resource);
    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      cache: resource === "chat" || resource === "channel" ? "no-store" : "default"
    });
    const payload = await response.json();
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.error || "Failed to load " + resource + ".");
    }
    return payload.ok === true ? payload : { ok: true, source: "public", resource: resource, data: payload };
  }

  function loadInfoBaseline() {
    if (!infoBaselinePromise) {
      infoBaselinePromise = fetch("./info.txt", { headers: { Accept: "application/json, text/plain" }, cache: "no-store" })
        .then(function (response) {
          if (!response.ok) throw new Error("info.txt returned " + response.status + ".");
          return response.text();
        })
        .then(function (text) {
          const data = JSON.parse(text);
          if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("info.txt must contain a JSON object.");
          const embedded = window.LILITH_INFO_FALLBACK || {};
          infoBaseline = Object.assign({}, embedded, data, {
            stats: Object.assign({}, embedded.stats || {}, data.stats || {}),
            content: Object.assign({}, embedded.content || {}, data.content || {})
          });
        })
        .catch(function (error) {
          console.warn("Could not load the info.txt baseline; using configured defaults.", error);
        });
    }
    return infoBaselinePromise.then(function () { return infoBaseline; });
  }

  function renderSocials() {
    const container = byId("social-grid");
    const fragment = document.createDocumentFragment();
    config.socials.forEach(function (social) {
      const card = document.createElement(social.url ? "a" : "div");
      card.className = "social-card " + social.style + (social.url ? "" : " disabled");
      if (social.url) {
        card.href = social.url;
        card.target = "_blank";
        card.rel = "noopener noreferrer";
      } else {
        card.setAttribute("aria-disabled", "true");
      }
      const artwork = document.createElement("img");
      artwork.className = "social-art";
      artwork.src = social.image;
      artwork.alt = social.imageAlt;
      artwork.loading = "lazy";
      artwork.decoding = "async";
      const name = document.createElement("span");
      name.className = "social-name";
      name.textContent = social.name;
      const label = document.createElement("span");
      label.className = "social-handle";
      label.textContent = social.label;
      const info = document.createElement("span");
      info.className = "social-info";
      const arrow = document.createElement("span");
      arrow.className = "social-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      const copy = document.createElement("span");
      copy.className = "social-copy";
      copy.append(name, label);
      info.append(copy, arrow);
      card.append(artwork, info);
      fragment.appendChild(card);
    });
    container.replaceChildren(fragment);
  }

  function emoteItems(data, key) {
    if (!data || typeof data !== "object") return [];
    if (Array.isArray(data)) return key === "emotes" ? data : [];
    const value = data[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      return Object.keys(value).map(function (name) {
        const item = value[name];
        return item && typeof item === "object" ? Object.assign({ name: name }, item) : null;
      }).filter(Boolean);
    }
    for (const nestedKey of ["data", "items", "result"]) {
      if (data[nestedKey] && typeof data[nestedKey] === "object") {
        const nested = emoteItems(data[nestedKey], key);
        if (nested.length) return nested;
      }
    }
    return [];
  }

  function mergeItems() {
    const result = [];
    const seen = new Set();
    Array.prototype.forEach.call(arguments, function (items) {
      items.forEach(function (item) {
        const id = firstDefined(item && item.id, item && item.emote_id);
        const name = firstDefined(item && item.name, item && item.slug, item && item.label);
        const key = id !== null ? "id:" + id : (name ? "name:" + String(name).toLowerCase() : "");
        if (!key || seen.has(key)) return;
        seen.add(key);
        result.push(item);
      });
    });
    return result;
  }

  function emoteImageUrl(item, isBadge) {
    const source = firstDefined(item.image, item.image_url, item.url, item.src);
    if (typeof source === "string" && source.startsWith("https://")) return source;
    const id = firstDefined(item.id, item.emote_id);
    if (id === null) return "";
    return isBadge
      ? "https://files.kick.com/channel_subscriber_badges/" + encodeURIComponent(id) + "/conversion/original-fullsize.png"
      : "https://files.kick.com/emotes/" + encodeURIComponent(id) + "/fullsize";
  }

  function renderEmotes() {
    const baseline = infoBaseline.emotes || {};
    const emotes = mergeItems(
      emoteItems(firebaseEmotesData, "emotes"),
      emoteItems(webEmotesData, "emotes"),
      emoteItems(baseline, "emotes")
    );
    const badges = mergeItems(
      emoteItems(firebaseEmotesData, "badges"),
      emoteItems(webEmotesData, "badges"),
      emoteItems(baseline, "badges")
    );
    const emotesGrid = byId("lilith-emotes-grid");
    const badgesGrid = byId("subscriber-badges-grid");
    if (!emotesGrid || !badgesGrid) return;

    emotesGrid.replaceChildren();
    emotes.forEach(function (item) {
      const tile = document.createElement("span");
      tile.className = "emote-tile";
      const image = document.createElement("img");
      image.src = emoteImageUrl(item, false);
      image.alt = "";
      image.loading = "lazy";
      image.onerror = function () { image.hidden = true; };
      const label = document.createElement("small");
      label.textContent = String(firstDefined(item.name, item.slug, item.label, item.id, "2YA emote"));
      tile.append(image, label);
      emotesGrid.appendChild(tile);
    });

    badgesGrid.replaceChildren();
    badges.forEach(function (item) {
      const badge = document.createElement("span");
      badge.className = "subscriber-badge";
      const image = document.createElement("img");
      image.src = emoteImageUrl(item, true);
      image.alt = "";
      image.loading = "lazy";
      image.onerror = function () { image.hidden = true; };
      const label = document.createElement("span");
      label.textContent = String(firstDefined(item.label, item.name, item.months ? item.months + " months" : "", "Subscriber"));
      badge.append(image, label);
      badgesGrid.appendChild(badge);
    });
  }

  async function loadEmotes() {
    await loadInfoBaseline();
    renderEmotes();
    try {
      const response = await fetch("/api/channel-emotes", { headers: { Accept: "application/json" }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Kick emotes could not be loaded.");
      const documentPage = new DOMParser().parseFromString(payload.html, "text/html");
      const found = [];
      const foundBadges = [];
      documentPage.querySelectorAll("img[src], img[data-src]").forEach(function (image) {
        const source = image.getAttribute("src") || image.getAttribute("data-src") || "";
        const emote = source.match(/\/emotes\/(\d+)\/fullsize/);
        if (emote) found.push({ id: emote[1], name: image.alt || image.getAttribute("title") || "Kick emote" });
        const badge = source.match(/\/channel_subscriber_badges\/(\d+)(?:\/conversion\/[^/?#]+)?/);
        if (badge) foundBadges.push({ id: badge[1], name: image.alt || image.getAttribute("title") || "Subscriber", image: source });
      });
      if (!found.length && !foundBadges.length) throw new Error("Kick emote page contained no readable assets.");
      webEmotesData = { emotes: found, badges: foundBadges };
      renderEmotes();
    } catch (error) {
      console.warn("Live emotes are unavailable; keeping info.txt and Firebase assets.", error);
    }
  }

  function subscribeEmotes() {
    if (!database) return;
    try {
      onValue(ref("emotes"), function (snapshot) {
        const data = snapshot.val();
        if (!data || typeof data !== "object") return;
        if (!emoteItems(data, "emotes").length && !emoteItems(data, "badges").length) return;
        firebaseEmotesData = data;
        renderEmotes();
      }, function (error) {
        databaseError("emotes", error);
      });
    } catch (error) {
      databaseError("emotes", error);
    }
  }

  function renderDiscord(data) {
    const profile = data && (data.profile || data);
    const guild = data && data.guild;
    const fallback = config.fallbacks.discord;
    const name = firstDefined(profile && profile.name, guild && guild.name, fallback.name);
    const members = firstDefined(profile && profile.member_count, profile && profile.approximate_member_count, profile && profile.members, data && data.members, fallback.members);
    const online = firstDefined(profile && profile.online_count, profile && profile.approximate_presence_count, profile && profile.online, data && data.online, fallback.online);
    const profileGames = Array.isArray(profile && profile.games)
      ? profile.games.map(function (game) { return typeof game === "string" ? game : game && game.name; })
        .filter(function (game) { return typeof game === "string" && game; })
      : [];
    const games = profileGames.length ? profileGames : fallback.games;
    setText("discord-name", name);
    const meta = byId("discord-meta");
    const membersLabel = document.createElement("span");
    membersLabel.className = "discord-stat discord-members-stat";
    const membersValue = document.createElement("strong");
    membersValue.textContent = formatNumber(members);
    membersLabel.append(membersValue, document.createTextNode(" عضو"));
    const onlineLabel = document.createElement("span");
    onlineLabel.className = "discord-stat discord-online-stat";
    const onlineValue = document.createElement("strong");
    onlineValue.textContent = formatNumber(online);
    const onlineDot = document.createElement("span");
    onlineDot.className = "discord-live-dot";
    onlineDot.setAttribute("aria-hidden", "true");
    onlineLabel.append(onlineDot);
    onlineLabel.append(onlineValue, document.createTextNode(" متصل"));
    const gamesLabel = document.createElement("span");
    gamesLabel.className = "discord-games";
    games.slice(0, 3).forEach(function (game) {
      const gameLabel = document.createElement("span");
      gameLabel.className = "discord-game";
      gameLabel.textContent = game;
      gamesLabel.appendChild(gameLabel);
    });
    meta.replaceChildren(membersLabel, onlineLabel, gamesLabel);
  }

  function renderCommunityStats(data) {
    const discord = data.discord || data.discordStats || {};
    const games = Array.isArray(discord.games) ? discord.games : config.fallbacks.discord.games;
    renderDiscord({
      name: firstDefined(discord.name, data.discordName, config.fallbacks.discord.name),
      members: firstDefined(discord.members, discord.member_count, discord.approximate_member_count),
      online: firstDefined(discord.online, discord.online_count, discord.approximate_presence_count),
      profile: {
        games: games,
        members: firstDefined(discord.members, discord.member_count, discord.approximate_member_count),
        online: firstDefined(discord.online, discord.online_count, discord.approximate_presence_count)
      }
    });

    const channel = data.channel || data.kick || {};
    const followers = firstDefined(channel.followers, channel.followers_count, data.followers, data.followersCount);
    if (followers !== null) setText("follower-count", formatNumber(followers));
  }

  function applyStats(data) {
    const base = infoBaseline.stats || {};
    const incoming = data || {};
    const merged = Object.assign({}, base, incoming);
    const incomingChannel = incoming.channel || incoming.kick || {};
    merged.discord = Object.assign({}, base.discord || {}, incoming.discord || incoming.discordStats || {});
    merged.channel = Object.assign({}, base.channel || {}, incomingChannel);
    const incomingFollowers = firstDefined(
      incomingChannel.followers_count,
      incomingChannel.followers,
      incoming.followers,
      incoming.followersCount
    );
    if (incomingFollowers !== null) merged.channel.followers_count = incomingFollowers;
    renderCommunityStats(merged);
  }

  function subscribeCommunityStats() {
    if (!database) return;
    try {
      onValue(ref("stats"), function (snapshot) {
        const data = snapshot.val();
        if (data && typeof data === "object") {
          firebaseStatsLoaded = true;
          firebaseStatsData = data;
          applyStats(data);
        }
      }, function (error) {
        databaseError("stats", error);
      });
    } catch (error) {
      databaseError("stats", error);
    }
  }

  function subscribeChat() {
    if (!database) return;
    try {
      onValue(ref("chat"), function (snapshot) {
        const messages = normalizeChat(snapshot.val());
        if (!messages.length) return;
        firebaseChatLoaded = true;
        chatMessages = messages;
        renderChat();
        setText("chat-updated", "مباشر من Firebase");
      }, function (error) {
        databaseError("chat", error);
        setText("chat-updated", "تعذّر الاتصال بـ Firebase · إعادة المحاولة");
      });
    } catch (error) {
      databaseError("chat", error);
    }
  }

  function subscribeMembers() {
    if (!database) return;
    try {
      onValue(ref("members"), function (snapshot) {
        const members = snapshot.val();
        if (!members || typeof members !== "object") return;
        let picturesChanged = false;
        const entries = Object.keys(members).map(function (key) {
          const member = members[key];
          if (!member || typeof member !== "object") return null;
          const name = member.username || key;
          const picture = safeProfilePicture(firstDefined(member.profilePicture, member.profile_picture, member.profile_pic));
          const memberKey = String(name).trim().toLowerCase();
          if (picture && memberKey && profilePicturesByUsername[memberKey] !== picture) {
            profilePicturesByUsername[memberKey] = picture;
            picturesChanged = true;
          }
          if (member.identityVerified !== true || !member.botrix) return null;
          return Object.assign({}, member.botrix, { name: name, profile_picture: picture });
        }).filter(Boolean);
        if (picturesChanged) {
          renderLeaderboard();
          renderResolvedContent();
        }
        if (!entries.length || firebaseLeaderboardLoaded || botrixLeaderboardLoaded) return;
        setLeaderboard(entries);
        setText("leaderboard-source", "أعضاء موثقون من Firebase");
        renderLeaderboard();
      }, function (error) {
        databaseError("members", error);
      });
    } catch (error) {
      databaseError("members", error);
    }
  }

  function setBannerImage(channel) {
    const candidates = [
      "./lilith banner.jpg",
      channel && channel.banner_image && channel.banner_image.src,
      channel && channel.offline_banner_image && channel.offline_banner_image.src,
      channel && channel.user && channel.user.banner_image && channel.user.banner_image.src,
      channel && channel.bannerImage,
      config.channel.bannerImage,
      "./officiel kick.png"
    ].filter(function (value) {
      return typeof value === "string" && (value.startsWith("https://") || value.startsWith("./"));
    });
    if (!candidates.length) return;
    const banner = byId("hero-banner");
    const image = new Image();
    let candidateIndex = 0;
    image.onload = function () {
      const source = image.src.replace(/['"\\]/g, "");
      banner.style.backgroundImage = "linear-gradient(90deg,rgba(13,9,15,.84),rgba(17,11,17,.64) 54%,rgba(16,12,16,.22)),linear-gradient(0deg,rgba(14,9,15,.8),transparent 40%),url('" + source + "')";
      banner.classList.add("has-image");
    };
    image.onerror = function () {
      candidateIndex += 1;
      if (candidateIndex < candidates.length) image.src = candidates[candidateIndex];
    };
    image.src = candidates[0];
  }

  function setPlayerStatus(state) {
    const labels = {
      live: "Live now",
      offline: "Offline"
    };
    const status = byId("player-live-status");
    if (!status) return;
    status.dataset.state = state;
    setText("player-live-text", labels[state] || labels.offline);
  }

  function renderChannel(data, liveData) {
    const channel = data && (data.data || data);
    if (!channel || typeof channel !== "object") return;
    setBannerImage(channel);
    let remoteStream = liveData;
    for (let depth = 0; depth < 4 && remoteStream && typeof remoteStream === "object" && !Array.isArray(remoteStream) && remoteStream.data && typeof remoteStream.data === "object"; depth += 1) {
      remoteStream = remoteStream.data;
    }
    const remoteCandidate = remoteStream && firstDefined(remoteStream.livestream, remoteStream.stream, remoteStream);
    const hasRemoteStream = remoteCandidate && typeof remoteCandidate === "object" && Object.keys(remoteCandidate).length > 0;
    const channelStream = firstDefined(channel.livestream, channel.stream);
    const livestream = hasRemoteStream ? remoteCandidate : channelStream;
    const channelLiveState = typeof channel.is_live === "boolean"
      ? channel.is_live
      : (channelStream && typeof channelStream.is_live === "boolean" ? channelStream.is_live : null);
    const streamLiveState = hasRemoteStream && typeof remoteCandidate.is_live === "boolean" ? remoteCandidate.is_live : null;
    const isLive = streamLiveState !== null
      ? streamLiveState
      : (channelLiveState !== null ? channelLiveState : Boolean(livestream && typeof livestream === "object" && Object.keys(livestream).length));
    setPlayerStatus(isLive ? "live" : "offline");
    const status = byId("live-status");
    status.classList.toggle("is-live", isLive);
    status.classList.toggle("is-offline", !isLive);
    setText("live-status-text", isLive ? "مباشر" : "القناة غير مباشرة حالياً");
    const followers = firstDefined(
      channel.followers_count,
      channel.followers,
      channel.followersCount,
      channel.user && channel.user.followers_count,
      config.channel.followersFallback
    );
    const viewers = isLive
      ? firstDefined(livestream && livestream.viewer_count, livestream && livestream.viewers, channel.viewer_count, channel.viewers)
      : null;
    setText("follower-count", followers === null ? "—" : formatNumber(followers));
    setText("viewer-count", viewers === null ? "—" : formatNumber(viewers));
    const description = firstDefined(channel.user && channel.user.bio, channel.user && channel.user.description, channel.description, config.channel.description);
    if (description) setText("channel-description", description);
  }

  function renderLeaderboard() {
    const query = byId("leaderboard-search").value.trim().toLowerCase();
    const sortKey = byId("leaderboard-sort").value;
    const ranked = sortedLeaderboard(leaderboard, sortKey);
    const sorted = ranked.filter(function (entry) {
      return String(entry.name || "").toLowerCase().includes(query);
    });
    setText("leaderboard-count", formatNumber(sorted.length) + " عضو");
    const body = byId("leaderboard-body");
    if (!sorted.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "empty-state";
      cell.textContent = "لا توجد نتائج مطابقة.";
      row.appendChild(cell);
      body.replaceChildren(row);
      return;
    }
    const fragment = document.createDocumentFragment();
    sorted.forEach(function (entry) {
      const nameKey = String(entry.name || "").trim().toLowerCase();
      const currentRank = ranked.indexOf(entry) + 1;
      const movement = rankMovements[sortKey] && rankMovements[sortKey][nameKey];
      const row = document.createElement("tr");
      row.style.animationDelay = Math.min(currentRank - 1, 12) * 30 + "ms";
      if (movement) row.classList.add("rank-moved-" + movement.direction);
      const values = [
        { className: "rank-cell", value: String(currentRank), rank: true },
        { className: "user-cell", value: entry.name || "مشاهد" },
        { className: "", value: formatNumber(entry.level) },
        { className: "", value: formatNumber(entry.points) },
        { className: "", value: formatNumber(entry.xp) },
        { className: "", value: formatNumber(entry.watchtime) + " د" }
      ];
      values.forEach(function (item, cellIndex) {
        const cell = document.createElement("td");
        cell.className = item.className;
        if (item.rank) {
          const rankContent = document.createElement("span");
          rankContent.className = "rank-cell-content";
          const rank = document.createElement("span");
          rank.className = "rank" + (currentRank <= 3 ? " top-" + ["one", "two", "three"][currentRank - 1] : "");
          rank.textContent = item.value;
          rankContent.appendChild(rank);
          if (movement) {
            const indicator = document.createElement("span");
            indicator.className = "rank-change rank-change-" + movement.direction;
            indicator.textContent = String(movement.distance) + (movement.direction === "up" ? "↑" : "↓");
            indicator.setAttribute("aria-label", (movement.direction === "up" ? "صعود" : "تراجع") + " من المركز " + movement.previousRank + " إلى " + movement.currentRank);
            indicator.title = "المركز السابق: " + movement.previousRank + " — الحالي: " + movement.currentRank;
            rankContent.appendChild(indicator);
          }
          cell.appendChild(rankContent);
        } else if (cellIndex === 1) {
          const userContent = document.createElement("span");
          userContent.className = "user-cell-content";
          const avatar = createUserAvatar(item.value, profilePictureFor(entry, item.value), "user-avatar");
          const name = document.createElement("span");
          name.className = "leaderboard-username";
          name.textContent = item.value;
          userContent.append(avatar, name);
          cell.appendChild(userContent);
        } else if (cellIndex === 2) {
          const level = document.createElement("span");
          level.className = "level-chip";
          level.textContent = item.value;
          cell.appendChild(level);
        } else {
          cell.textContent = item.value;
        }
        row.appendChild(cell);
      });
      fragment.appendChild(row);
    });
    body.replaceChildren(fragment);
  }

  function normalizeChat(data) {
    let messages = asList(data);
    if (!messages.length && data && typeof data === "object" && !Array.isArray(data)) {
      messages = Object.keys(data).map(function (key) { return data[key]; });
    }
    return messages.filter(function (message) {
      return message && typeof message === "object";
    }).map(function (message) {
      const user = message.sender || message.user || message.user_info || {};
      const identity = user.identity || {};
      const content = firstDefined(message.content, message.message, message.text, "");
      return {
        id: firstDefined(message.id, message.message_id, ""),
        name: String(firstDefined(user.username, user.slug, user.name, message.username, message.sender_username, "مشاهد")),
        profile_picture: firstDefined(user.profile_picture, user.profile_pic, user.avatar, message.profile_picture, message.profile_pic, message.avatar),
        color: safeChatColor(identity.color),
        content: typeof content === "string" ? content : String(content),
        time: firstDefined(message.created_at, message.timestamp, message.time, "")
      };
    }).filter(function (message) { return message.content.trim(); });
  }

  function safeChatColor(value) {
    if (typeof value !== "string") return "";
    const color = value.trim();
    return /^#[\da-f]{3,8}$/i.test(color) ||
      /^rgba?\(\s*[\d.%\s,]+\)$/i.test(color) ||
      /^hsla?\(\s*[\d.%\s,deg]+\)$/i.test(color) ? color : "";
  }

  function appendChatContent(container, content) {
    const pattern = /\[emote:(\d+):([^\]]+)\]/g;
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(content))) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(content.slice(lastIndex, match.index)));
      }
      const wrapper = document.createElement("span");
      wrapper.className = "chat-emote";
      const image = document.createElement("img");
      image.src = "https://files.kick.com/emotes/" + match[1] + "/fullsize";
      image.alt = match[2];
      image.loading = "lazy";
      const fallback = document.createElement("span");
      fallback.className = "chat-emote-fallback";
      fallback.textContent = match[2];
      fallback.hidden = true;
      image.onerror = function () {
        image.hidden = true;
        fallback.hidden = false;
      };
      wrapper.append(image, fallback);
      container.appendChild(wrapper);
      lastIndex = pattern.lastIndex;
    }
    if (lastIndex < content.length) {
      container.appendChild(document.createTextNode(content.slice(lastIndex)));
    }
  }

  function renderChat() {
    const query = byId("chat-search").value.trim().toLowerCase();
    const messages = chatMessages.filter(function (message) {
      return message.name.toLowerCase().includes(query) || message.content.toLowerCase().includes(query);
    });
    const feed = byId("chat-feed");
    if (!messages.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = chatMessages.length
        ? "لا توجد رسائل مطابقة."
        : "لا توجد رسائل حديثة للعرض حالياً — يتم تحديث الشات تلقائياً.";
      feed.replaceChildren(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    messages.slice(-60).forEach(function (message) {
      const item = document.createElement("div");
      item.className = "chat-message";
      if (message.id !== "") item.dataset.messageId = String(message.id);
      const avatar = createUserAvatar(message.name, profilePictureFor(message, message.name), "chat-avatar");
      const body = document.createElement("div");
      body.className = "chat-message-body";
      const head = document.createElement("div");
      head.className = "chat-message-head";
      const name = document.createElement("span");
      name.className = "chat-username";
      name.textContent = message.name;
      if (message.color) name.style.color = message.color;
      const time = document.createElement("span");
      time.className = "chat-time";
      const parsed = new Date(message.time);
      time.textContent = message.time && !Number.isNaN(parsed.getTime()) ? parsed.toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }) : "";
      head.append(name, time);
      const text = document.createElement("p");
      text.className = "chat-text";
      appendChatContent(text, message.content);
      body.append(head, text);
      item.append(avatar, body);
      fragment.appendChild(item);
    });
    feed.replaceChildren(fragment);
  }

  function itemTitle(item) {
    if (typeof item === "string") return item;
    return firstDefined(item.title, item.name, item.category_name, item.game_name, item.slug, "محتوى من القناة");
  }

  function renderMedia(data, containerId, emptyMessage, kind) {
    const list = asList(data).slice(0, 4);
    const container = byId(containerId);
    if (!list.length) {
      container.replaceChildren();
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = emptyMessage;
      container.appendChild(empty);
      container.closest(".content-panel").hidden = false;
      updateContentGrid();
      return;
    }
    const fragment = document.createDocumentFragment();
    list.forEach(function (item) {
        const id = firstDefined(item.id, item.video_id, item.slug);
        const url = firstDefined(
          item.url,
          item.video_url,
          item.clip_url,
          kind === "clips" && id ? "https://kick.com/lilith_2ya?clip=" + encodeURIComponent(id) : null,
          kind === "videos" && id ? "https://kick.com/video/" + encodeURIComponent(id) : null,
          item.playback_url
        );
        const title = itemTitle(item);
        const card = document.createElement("div");
        card.className = "media-item";
        const thumb = document.createElement("span");
        thumb.className = "media-thumb";
        const imageUrl = firstDefined(
          item.thumbnail_url,
          item.thumbnail && item.thumbnail.src,
          item.thumbnail && item.thumbnail.url,
          item.thumbnail,
          item.preview,
          item.cover
        );
        if (typeof imageUrl === "string" && imageUrl.startsWith("https://")) {
          const image = document.createElement("img");
          image.src = imageUrl;
          image.alt = "";
          image.loading = "lazy";
          image.onerror = function () {
            if (image.dataset.fallback) image.remove();
            else {
              image.dataset.fallback = "true";
              image.src = "./logo.jpg";
            }
          };
          thumb.appendChild(image);
        } else thumb.textContent = "▶";
        const info = document.createElement("div");
        info.className = "media-info";
        if (typeof url === "string" && url.startsWith("https://")) {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = title;
          info.appendChild(link);
        } else {
          const titleNode = document.createElement("span");
          titleNode.textContent = title;
          info.appendChild(titleNode);
        }
        const meta = document.createElement("span");
        const views = firstDefined(item.views, item.views_count, item.view_count, item.viewer_count);
        meta.textContent = views === null ? "من قناة Lilith_2ya" : formatNumber(views) + " مشاهدة";
        info.appendChild(meta);
        card.append(thumb, info);
        fragment.appendChild(card);
    });
    container.closest(".content-panel").hidden = false;
    container.replaceChildren(fragment);
    updateContentGrid();
  }

  function updateContentGrid() {
    const grid = document.querySelector(".content-grid");
    if (grid) grid.hidden = !Array.from(grid.children).some(function (child) { return !child.hidden; });
  }

  function renderLeaderboardList(data, id) {
    const list = asList(data).slice(0, 5);
    const container = byId(id);
    const board = container.closest(".mini-board");
    if (!list.length) {
      container.replaceChildren();
      const empty = document.createElement("span");
      empty.className = "muted";
      empty.textContent = "لا توجد بيانات متاحة حالياً.";
      container.appendChild(empty);
      board.hidden = false;
      updateCommunityLeaderboards();
      return;
    }
    const fragment = document.createDocumentFragment();
    list.forEach(function (item, index) {
      const row = document.createElement("div");
      row.className = "mini-row";
      const person = document.createElement("div");
      person.className = "mini-row-person";
      const username = String(firstDefined(item.username, item.name, item.user && item.user.username, "مشاهد"));
      const rank = document.createElement("span");
      rank.className = "mini-row-rank";
      rank.textContent = String(index + 1);
      const avatar = createUserAvatar(username, profilePictureFor(item, username), "mini-avatar");
      const name = document.createElement("span");
      name.className = "mini-row-name";
      name.textContent = username;
      person.append(rank, avatar, name);
      const value = document.createElement("span");
      value.className = "mini-row-value";
      value.textContent = formatNumber(firstDefined(item.amount, item.quantity, item.total, item.count, item.kicks, item.value));
      row.append(person, value);
      fragment.appendChild(row);
    });
    board.hidden = false;
    updateCommunityLeaderboards();
    container.replaceChildren(fragment);
  }

  function updateCommunityLeaderboards() {
    const section = document.querySelector(".community-leaderboards");
    if (section) section.hidden = !Array.from(section.children).some(function (child) { return !child.hidden; });
  }

  function updateCompactPanel() {
    const panel = byId("prediction-block").closest(".compact-panel");
    const categories = byId("category-list").closest(".category-block");
    panel.hidden = byId("prediction-block").hidden && categories.hidden;
  }

  function unwrapPrediction(data) {
    let prediction = data;
    for (let depth = 0; depth < 5 && prediction && typeof prediction === "object" && !prediction.title; depth += 1) {
      prediction = firstDefined(prediction.prediction, prediction.data, prediction.result);
    }
    return prediction && typeof prediction === "object" ? prediction : null;
  }

  function renderPredictionDetails(data) {
    const prediction = unwrapPrediction(data);
    const container = byId("prediction-details");
    const fields = [
      ["id", prediction && prediction.id],
      ["channel_id", prediction && prediction.channel_id],
      ["title", prediction && prediction.title],
      ["duration", prediction && prediction.duration],
      ["created_at", prediction && prediction.created_at],
      ["updated_at", prediction && prediction.updated_at],
      ["locked_at", prediction && prediction.locked_at],
      ["state", prediction && prediction.state]
    ];
    const details = document.createElement("dl");
    details.className = "prediction-details-grid";
    fields.forEach(function (field) {
      const wrapper = document.createElement("div");
      wrapper.className = "prediction-detail";
      const label = document.createElement("dt");
      label.textContent = field[0];
      const value = document.createElement("dd");
      value.textContent = field[1] === null || field[1] === undefined || field[1] === "" ? "—" : String(field[1]);
      wrapper.append(label, value);
      details.appendChild(wrapper);
    });
    container.replaceChildren(details);

    const outcomes = asList(prediction && prediction.outcomes);
    if (!outcomes.length) return;
    const outcomeList = document.createElement("div");
    outcomeList.className = "prediction-outcomes";
    outcomes.forEach(function (outcome) {
      const card = document.createElement("article");
      card.className = "prediction-outcome";
      const title = document.createElement("h3");
      title.textContent = String(firstDefined(outcome.title, "Outcome"));
      card.appendChild(title);
      const outcomeDetails = document.createElement("dl");
      outcomeDetails.className = "prediction-details-grid";
      [
        ["id", outcome.id],
        ["total_vote_amount", outcome.total_vote_amount],
        ["vote_count", outcome.vote_count],
        ["return_rate", outcome.return_rate]
      ].forEach(function (field) {
        const wrapper = document.createElement("div");
        wrapper.className = "prediction-detail";
        const label = document.createElement("dt");
        label.textContent = field[0];
        const value = document.createElement("dd");
        value.textContent = field[1] === null || field[1] === undefined || field[1] === "" ? "—" : String(field[1]);
        wrapper.append(label, value);
        outcomeDetails.appendChild(wrapper);
      });
      card.appendChild(outcomeDetails);
      const usersList = document.createElement("ul");
      usersList.className = "prediction-top-users";
      asList(outcome.top_users).forEach(function (user) {
        const row = document.createElement("li");
        row.textContent = "id: " + String(firstDefined(user.id, "—")) +
          " · " + String(firstDefined(user.username, "—")) +
          " · amount: " + String(firstDefined(user.amount, "—"));
        usersList.appendChild(row);
      });
      if (usersList.children.length) card.appendChild(usersList);
      outcomeList.appendChild(card);
    });
    container.appendChild(outcomeList);
  }

  function renderPrediction(data) {
    const prediction = unwrapPrediction(data);
    const container = byId("prediction-content");
    if (!prediction || typeof prediction !== "object" || !prediction.title) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "لا توجد تحديات متاحة حالياً.";
      container.replaceChildren(empty);
      byId("prediction-block").hidden = false;
      updateCompactPanel();
      return;
    }
      const title = document.createElement("p");
      title.className = "prediction-title";
      title.textContent = prediction.title;
      const options = asList(prediction.options || prediction.answers || prediction.outcomes);
      const fragment = document.createDocumentFragment();
      fragment.appendChild(title);
      options.forEach(function (option) {
        const votes = Number(firstDefined(option.votes, option.vote_count, option.amount, option.total_vote_amount, 0)) || 0;
        const total = options.reduce(function (sum, current) {
          return sum + (Number(firstDefined(current.votes, current.vote_count, current.amount, current.total_vote_amount, 0)) || 0);
        }, 0);
        const row = document.createElement("div");
        row.className = "prediction-option";
        const label = document.createElement("span");
        label.textContent = firstDefined(option.label, option.title, option.name, "خيار");
        const count = document.createElement("span");
        count.textContent = formatNumber(votes);
        const wrap = document.createElement("div");
        const bar = document.createElement("div");
        bar.className = "prediction-bar";
        const fill = document.createElement("span");
        fill.style.width = (total ? Math.min(100, votes / total * 100) : 0) + "%";
        bar.appendChild(fill);
        wrap.append(row, bar);
        row.append(label, count);
        fragment.appendChild(wrap);
      });
      const state = document.createElement("span");
      state.className = "prediction-state";
      state.textContent = firstDefined(prediction.status, prediction.state, "آخر توقع");
      fragment.appendChild(state);
      const detailsButton = document.createElement("button");
      detailsButton.className = "button button-ghost prediction-details-button";
      detailsButton.type = "button";
      detailsButton.textContent = "عرض تفاصيل التوقع";
      detailsButton.addEventListener("click", function () {
        renderPredictionDetails(prediction);
        const dialog = byId("prediction-dialog");
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
      });
      fragment.appendChild(detailsButton);
    byId("prediction-block").hidden = false;
    updateCompactPanel();
    container.replaceChildren(fragment);
  }

  function renderCategories(data) {
    const categories = asList(data).slice(0, 6);
    const container = byId("category-list");
    if (!categories.length) {
      container.textContent = "لا توجد تصنيفات متاحة حالياً.";
      container.classList.add("muted");
      container.closest(".category-block").hidden = false;
      updateCompactPanel();
      return;
    }
      const fragment = document.createDocumentFragment();
      categories.forEach(function (category) {
        const chip = document.createElement("span");
        chip.className = "category-chip";
        chip.textContent = itemTitle(category);
        fragment.appendChild(chip);
      });
    container.classList.remove("muted");
    container.closest(".category-block").hidden = false;
    updateCompactPanel();
    container.replaceChildren(fragment);
  }

  async function loadLeaderboard() {
    await loadInfoBaseline();
    const savedEntries = leaderboardEntries(infoBaseline.leaderboard);
    if (savedEntries.length) {
      setLeaderboard(savedEntries);
      setText("leaderboard-source", "بيانات المجتمع");
      renderLeaderboard();
    } else {
      setText("leaderboard-source", "بيانات المجتمع");
    }
    if (database) {
      try {
        onValue(ref("leaderboard"), function (snapshot) {
          const entries = leaderboardEntries(snapshot.val());
          if (!entries.length) return;
          firebaseLeaderboardLoaded = true;
          setLeaderboard(entries);
          setText("leaderboard-source", "مباشر من Firebase");
          renderLeaderboard();
        }, function (error) {
          databaseError("leaderboard", error);
        });
      } catch (error) {
        databaseError("leaderboard", error);
      }
      subscribeMembers();
    }

    try {
      const payload = await fetchResource("botrix");
      const entries = leaderboardEntries(payload.data);
      if (entries.length && !firebaseLeaderboardLoaded) {
        botrixLeaderboardLoaded = true;
        setLeaderboard(entries);
        setText("leaderboard-source", "مباشر من BotRix");
        renderLeaderboard();
      }
    } catch (error) {
      console.warn("Live leaderboard is unavailable; keeping Firebase or info.txt data.", error);
    }
  }

  function renderResolvedContent() {
    contentData = Object.assign({}, infoBaseline.content || {}, publicContentData, firebaseContentData);
    renderMedia(contentData.videos, "videos-list", "لا توجد فيديوهات متاحة حالياً.", "videos");
    renderMedia(contentData.clips, "clips-list", "لا توجد لقطات متاحة حالياً.", "clips");
    renderPrediction(contentData.prediction);
    renderCategories(contentData.categories);
    renderLeaderboardList(contentData.subscriptions, "subs-list");
    renderLeaderboardList(contentData.kicks, "kicks-list");
    if (!firebaseChatLoaded) {
      chatMessages = normalizeChat(contentData.chat);
      renderChat();
    }
  }

  function applyContent(data, source) {
    if (!data || typeof data !== "object") return;
    const target = source === "firebase" ? firebaseContentData : publicContentData;
    Object.keys(data).forEach(function (key) {
      const value = data[key];
      if (value === null || value === undefined) return;
      if (Array.isArray(value) && !value.length) return;
      if (typeof value === "object" && !Array.isArray(value) && !Object.keys(value).length) return;
      target[key] = value;
    });
    renderResolvedContent();
  }

  async function loadPublicContent() {
    const resources = [
      ["videos", "videos"],
      ["clips", "clips"],
      ["prediction", "prediction"],
      ["categories", "categories"],
      ["subscriptions", "subscriptions"],
      ["kicks", "kicks"],
      ["gifts", "gifts"]
    ];
    const results = await Promise.all(resources.map(async function (resource) {
      try {
        const payload = await fetchResource(resource[0]);
        return [resource[1], payload.data];
      } catch (error) {
        console.warn("Public " + resource[0] + " data is unavailable; keeping saved data.", error);
        return null;
      }
    }));
    const content = {};
    results.forEach(function (result) {
      if (result) content[result[0]] = result[1];
    });
    applyContent(content, "public");
  }

  async function loadContent() {
    await loadInfoBaseline();
    renderResolvedContent();
    if (database) {
      try {
        onValue(ref("content"), function (snapshot) {
          applyContent(snapshot.val(), "firebase");
        }, function (error) {
          databaseError("content", error);
        });
      } catch (error) {
        databaseError("content", error);
      }
    }
    loadPublicContent();
  }

  async function loadChannel() {
    const results = await Promise.all([
      fetchResource("channel").then(function (payload) { return { value: payload.data }; })
        .catch(function (error) { console.warn("Live channel data is unavailable.", error); return { error: error }; }),
      fetchResource("livestream").then(function (payload) { return { value: payload.data }; })
        .catch(function (error) { console.warn("Live stream data is unavailable.", error); return { error: error }; })
    ]);
    if (results[0].error && results[1].error) return;
    renderChannel(results[0].value || {}, results[1].value);
  }

  async function loadDiscord() {
    try {
      const payload = await fetchResource("discord");
      renderDiscord(payload.data);
    } catch (error) {
      console.warn("Live Discord data is unavailable; keeping configured community details.", error);
    }
  }

  function loadChatSettings() {
    if (!chatSettingsPromise) {
      chatSettingsPromise = fetchResource("chat-settings").then(function (payload) {
        window.LILITH_CHAT_SETTINGS = payload.data;
        return payload;
      }).catch(function (error) {
        console.warn("Kick chat settings are unavailable.", error);
        chatSettingsPromise = null;
        return null;
      });
    }
    return chatSettingsPromise;
  }

  async function loadChat() {
    if (firebaseChatLoaded) {
      loadChatSettings();
      return;
    }
    try {
      const results = await Promise.all([
        fetchResource("chat"),
        loadChatSettings()
      ]);
      const payload = results[0];
      const messages = normalizeChat(payload.data);
      const now = new Date();
      setText("chat-updated", "آخر تحديث " + now.toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }) + " · كل 30 ثانية");
      if (!messages.length) return;
      applyContent({ chat: payload.data }, "public");
    } catch (error) {
      console.warn("Live chat history is unavailable; keeping saved messages.", error);
      setText("chat-updated", "تعذّر تحديث الرسائل · إعادة المحاولة بعد 30 ثانية");
    }
  }

  async function applyInfoStats() {
    await loadInfoBaseline();
    if (firebaseStatsLoaded) applyStats(firebaseStatsData);
    else if (infoBaseline.stats && typeof infoBaseline.stats === "object") applyStats(infoBaseline.stats);
    else renderChannel({});
  }

  configureAuthLinks();
  renderSocials();
  initSakuraCanvas();
  updateMoroccoSchedule();
  window.setInterval(updateMoroccoSchedule, 60000);
  renderDiscord(config.fallbacks.discord);
  renderLeaderboard();
  renderMedia([], "videos-list", "لا توجد فيديوهات متاحة حالياً.");
  renderMedia([], "clips-list", "لا توجد لقطات متاحة حالياً.");
  renderPrediction(null);
  renderCategories([]);
  renderLeaderboardList([], "subs-list");
  renderLeaderboardList([], "kicks-list");
  setText("follower-count", formatNumber(config.channel.followersFallback));
  setText("viewer-count", "—");
  setText("live-status-text", "القناة غير مباشرة حالياً");
  setPlayerStatus("offline");
  byId("live-status").classList.add("is-offline");
  renderChat();
  byId("leaderboard-search").addEventListener("input", renderLeaderboard);
  byId("leaderboard-sort").addEventListener("change", renderLeaderboard);
  byId("chat-search").addEventListener("input", renderChat);
  const predictionDialog = byId("prediction-dialog");
  byId("prediction-dialog-close").addEventListener("click", function () { predictionDialog.close(); });
  predictionDialog.addEventListener("click", function (event) {
    if (event.target === predictionDialog) predictionDialog.close();
  });
  subscribeCommunityStats();
  subscribeChat();
  subscribeEmotes();
  loadEmotes();
  loadKickUser();
  loadLeaderboard();
  loadContent();
  applyInfoStats();
  loadChannel();
  loadDiscord();
  loadChat();
  window.setInterval(loadChannel, 120000);
  window.setInterval(loadChat, 30000);
  window.setInterval(loadDiscord, 300000);
  window.setInterval(loadPublicContent, 300000);
}());
