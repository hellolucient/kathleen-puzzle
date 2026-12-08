/* Kathleen's Kitchen. Free play. No timers, no fail states.
   Sounds are made on the device. Nothing is uploaded. */
(function () {
  "use strict";

  var ING = [
    { id:"egg", name:"Egg" },
    { id:"milk", name:"Milk" },
    { id:"flour", name:"Flour" },
    { id:"butter", name:"Butter" },
    { id:"sugar", name:"Sugar" },
    { id:"choc", name:"Chocolate" },
    { id:"berry", name:"Berry" },
    { id:"sprinkles", name:"Sprinkles" },
    { id:"honey", name:"Honey" },
    { id:"cheese", name:"Cheese" },
    { id:"tomato", name:"Tomato" },
    { id:"banana", name:"Banana" },
    { id:"fish", name:"Fish" },
    { id:"carrot", name:"Carrot" }
  ];

  var RECIPES = [
    { name:"Fairy cakes", steps:["flour","egg","sugar","milk"], place:"oven", dish:"cake" },
    { name:"Pancakes", steps:["flour","egg","milk"], place:"pan", dish:"pancakes" },
    { name:"Pizza", steps:["flour","tomato","cheese"], place:"oven", dish:"pizza" },
    { name:"Cupcakes", steps:["flour","egg","choc","sugar"], place:"oven", dish:"cake" }
  ];

  var DISH_SRC = {
    cake: "assets/dishes/cake.png",
    pancakes: "assets/dishes/pancakes.png",
    pizza: "assets/dishes/pizza.png",
    silly: "assets/dishes/silly.png"
  };

  var bins = { bowl:[], pan:[], oven:[], plate:[] };
  var rig = null;
  var audioCtx = null;
  var musicOn = false;
  var musicNodes = [];
  var IMG_W = 1280;
  var IMG_H = 720;
  var kathX = 0.48;
  var targetX = 0.48;
  var panX = 0.48;
  var focusName = null;
  var sceneBox = null;
  var NAMES = { fridge: "Fridge", bowl: "Bowl", pan: "Pan", oven: "Oven", plate: "Plate", shelf: "Shelf" };
  var SPOTS = {
    fridge: { x: 0.00, y: 0.18, w: 0.28, h: 0.70, ax: 0.13, ay: 0.50, stand: 0.36 },
    bowl: { x: 0.30, y: 0.50, w: 0.12, h: 0.10, ax: 0.36, ay: 0.545, stand: 0.46 },
    pan: { x: 0.62, y: 0.45, w: 0.16, h: 0.12, ax: 0.70, ay: 0.50, stand: 0.56 },
    oven: { x: 0.62, y: 0.56, w: 0.18, h: 0.32, ax: 0.71, ay: 0.72, stand: 0.56 },
    plate: { x: 0.84, y: 0.50, w: 0.13, h: 0.10, ax: 0.90, ay: 0.545, stand: 0.76 },
    shelf: { x: 0.66, y: 0.12, w: 0.18, h: 0.18, ax: 0.75, ay: 0.20, stand: 0.58 },
    garden: { x: 0.38, y: 0.05, w: 0.24, h: 0.20, stand: 0.48 }
  };
  var pending = null;
  var drag = null;
  var noteTimer = 0;
  var lastTick = 0;

  function has(ids, id) { return ids.indexOf(id) >= 0; }
  function silly(ids) {
    if (has(ids, "fish")) return true;
    if (has(ids, "carrot") && (has(ids, "sugar") || has(ids, "choc") || has(ids, "honey") || has(ids, "sprinkles"))) return true;
    return false;
  }
  function dishOf(ids) {
    if (!ids.length) return "";
    if (silly(ids)) return "silly";
    if (has(ids, "flour") && has(ids, "tomato") && has(ids, "cheese")) return "pizza";
    if (has(ids, "flour") && has(ids, "egg") && (has(ids, "sugar") || has(ids, "choc"))) return "cake";
    if (has(ids, "flour") && has(ids, "egg") && has(ids, "milk")) return "pancakes";
    return "mix";
  }

  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve();
    try {
      if (!audioCtx) audioCtx = new AC();
    } catch (err) {
      return Promise.resolve();
    }
    if (audioCtx.state === "suspended") return audioCtx.resume().catch(function () { return audioCtx; });
    return Promise.resolve(audioCtx);
  }

  function blip(freq, when, dur, type, gain) {
    if (!audioCtx) return;
    var t0 = audioCtx.currentTime + (when || 0);
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type || "triangle";
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function noiseBurst(seconds, center, q, gain) {
    if (!audioCtx) return;
    var rate = audioCtx.sampleRate;
    var n = Math.max(1, Math.floor(rate * seconds));
    var buf = audioCtx.createBuffer(1, n, rate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 0.6);
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    var filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = center;
    filter.Q.value = q;
    var g = audioCtx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(audioCtx.destination);
    src.start();
  }

  function chopSound() {
    noiseBurst(0.07, 1400, 0.8, 0.22);
    blip(180, 0, 0.06, "square", 0.05);
  }
  function sizzle() {
    noiseBurst(0.55, 3200, 0.45, 0.07);
    blip(420, 0.05, 0.12, "triangle", 0.03);
  }
  function ding() {
    blip(880, 0.15, 0.28, "sine", 0.09);
    blip(1320, 0.32, 0.4, "sine", 0.06);
  }

  function setNote(text) {
    var n = document.getElementById("note");
    n.textContent = text || "";
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(function () { n.textContent = ""; }, 1800);
  }

  function paintStation(name) {
    var ids = bins[name];
    var kind = dishOf(ids);
    var img = document.getElementById("dish-" + name);
    var spot = document.getElementById(name);
    spot.classList.toggle("on", ids.length > 0);
    if (DISH_SRC[kind]) {
      img.src = DISH_SRC[kind];
      img.hidden = false;
      img.style.animation = "none";
      void img.offsetWidth;
      img.style.animation = "";
    } else {
      img.hidden = true;
      img.removeAttribute("src");
    }
    document.getElementById("steam").classList.toggle("on", bins.pan.length > 0);
    document.getElementById("glow").classList.toggle("on", bins.oven.length > 0);
  }

  function reactionFor(ids, station) {
    var kind = dishOf(ids);
    if (kind === "silly") return "yuck";
    if (station === "oven") return "bake";
    if (station === "pan" && kind === "pancakes") return "flip";
    if (has(ids, "egg") && ids.length === 1) return "crack";
    if (station === "pan") return "stir";
    if (station === "bowl") return "stir";
    if (station === "plate") return "yum";
    return "yum";
  }

  function say(action) {
    if (action === "yuck") setNote("Bleh! Silly food!");
    else if (action === "yum") setNote("Yum!");
    else if (action === "bake") setNote("Out of the oven!");
    else if (action === "crack") setNote("Crack!");
    else if (action === "flip") setNote("Flip!");
    else if (action === "stir" || action === "whisk") setNote("Stir stir!");
    else if (action === "chop") setNote("Chop chop!");
  }

  function goTo(stationName, action) {
    var spot = SPOTS[stationName];
    targetX = spot && spot.stand != null ? spot.stand : 0.48;
    focusName = stationName;
    pending = { action: action, name: stationName };
  }

  function camSize() {
    if (!sceneBox || sceneBox.width < 2 || sceneBox.height < 2) return null;
    var w = sceneBox.width;
    var h = sceneBox.height;
    var scale = Math.max(w / IMG_W, h / IMG_H);
    return { w: w, h: h, scale: scale, dw: IMG_W * scale, dh: IMG_H * scale };
  }

  function desiredPan(cam) {
    var view = cam.w / cam.dw;
    var half = view * 0.5;
    var pan = kathX;
    var spot = focusName && SPOTS[focusName];
    if (spot && spot.ax != null) {
      var ax = spot.ax;
      var lo = ax - 0.34 * view;
      var hi = ax + 0.34 * view;
      var herLo = kathX - 0.22 * view;
      var herHi = kathX + 0.22 * view;
      var a = Math.max(lo, herLo, half);
      var b = Math.min(hi, herHi, 1 - half);
      if (a <= b) pan = Math.min(b, Math.max(a, kathX));
      else pan = Math.min(herHi, Math.max(herLo, (Math.max(lo, half) + Math.min(hi, 1 - half)) / 2));
    }
    if (pan < half) pan = half;
    if (pan > 1 - half) pan = 1 - half;
    return pan;
  }

  function pictureBox() {
    var cam = camSize();
    if (!cam) return null;
    var ox = cam.w * 0.5 - panX * cam.dw;
    if (ox > 0) ox = 0;
    if (ox < cam.w - cam.dw) ox = cam.w - cam.dw;
    var oy = (cam.h - cam.dh) * 0.5;
    if (oy > 0) oy = 0;
    if (oy < cam.h - cam.dh) oy = cam.h - cam.dh;
    return { ox: ox, oy: oy, dw: cam.dw, dh: cam.dh, scale: cam.scale, w: cam.w, h: cam.h };
  }

  function syncWorld() {
    var pic = pictureBox();
    if (!pic) return;
    var room = document.getElementById("room");
    room.style.transform = "translate3d(" + pic.ox + "px," + pic.oy + "px,0) scale(" + pic.scale + ")";
    var pixelH = pic.h * 0.60;
    var footX = pic.ox + kathX * pic.dw;
    var footY = pic.oy + 0.92 * pic.dh;
    function onBody(x, y) {
      if (y < footY - pixelH + 10 || y > footY - 6) return false;
      var t = (y - (footY - pixelH)) / pixelH;
      var half = pixelH * (520 / 1180) * 0.5 * (0.62 + 0.38 * t);
      return Math.abs(x - footX) < half;
    }
    function spotRect(s) {
      return {
        left: pic.ox + s.x * pic.dw,
        top: pic.oy + s.y * pic.dh,
        width: s.w * pic.dw,
        height: s.h * pic.dh
      };
    }
    var hiddenLeft = null;
    var hiddenRight = null;
    Object.keys(SPOTS).forEach(function (name) {
      var s = SPOTS[name];
      var el = document.getElementById(name);
      if (!el) return;
      var r = spotRect(s);
      var visLeft = Math.max(r.left, 6);
      var visRight = Math.min(r.left + r.width, pic.w - 6);
      var visTop = Math.max(r.top, 6);
      var visBottom = Math.min(r.top + r.height, pic.h - 6);
      var visW = visRight - visLeft;
      var visH = visBottom - visTop;
      var seen = visW > 36 && visH > 24 && visW > r.width * 0.22;
      if (s.ax == null) {
        el.style.visibility = seen ? "visible" : "hidden";
        if (!seen) return;
        el.style.left = visLeft + "px";
        el.style.top = visTop + "px";
        el.style.width = visW + "px";
        el.style.height = visH + "px";
        return;
      }
      if (!seen) {
        el.style.visibility = "hidden";
        if (s.ax < panX && (!hiddenLeft || s.ax > SPOTS[hiddenLeft].ax)) hiddenLeft = name;
        if (s.ax > panX && (!hiddenRight || s.ax < SPOTS[hiddenRight].ax)) hiddenRight = name;
        return;
      }
      var ax = Math.max(visLeft + 18, Math.min(visRight - 18, pic.ox + s.ax * pic.dw));
      var ay = Math.max(visTop + 16, Math.min(visBottom - 16, pic.oy + s.ay * pic.dh));
      if (onBody(ax, ay)) {
        var dir = ax < footX ? -1 : 1;
        var pushed = ax;
        var guard = 0;
        while (onBody(pushed, ay) && guard < 30) { pushed += dir * 6; guard++; }
        if (pushed < visLeft + 18 || pushed > visRight - 18 || onBody(pushed, ay)) {
          el.style.visibility = "hidden";
          return;
        }
        ax = pushed;
      }
      el.style.visibility = "visible";
      el.style.left = visLeft + "px";
      el.style.top = visTop + "px";
      el.style.width = Math.max(48, visW) + "px";
      el.style.height = Math.max(40, visH) + "px";
      var span = el.querySelector("span");
      if (span) {
        span.style.left = (ax - visLeft) + "px";
        span.style.top = (ay - visTop) + "px";
      }
    });
    function setPeek(id, name) {
      var el = document.getElementById(id);
      if (!el) return;
      if (!name) {
        el.hidden = true;
        delete el.dataset.goto;
        delete el.dataset.station;
        return;
      }
      el.hidden = false;
      el.textContent = NAMES[name];
      el.dataset.goto = name;
      if (name === "bowl" || name === "pan" || name === "oven" || name === "plate") el.dataset.station = name;
      else delete el.dataset.station;
    }
    setPeek("peek-left", hiddenLeft);
    setPeek("peek-right", hiddenRight);
    var fridge = spotRect(SPOTS.fridge);
    var panel = document.getElementById("fridge-open");
    if (panel.classList.contains("open")) {
      var left = Math.max(0, fridge.left);
      var top = Math.max(0, fridge.top);
      var right = Math.min(pic.w, fridge.left + fridge.width);
      var bottom = Math.min(pic.h, fridge.top + fridge.height);
      panel.style.left = left + "px";
      panel.style.top = top + "px";
      panel.style.width = Math.max(0, right - left) + "px";
      panel.style.height = Math.max(0, bottom - top) + "px";
      var close = document.getElementById("fridge-close");
      close.style.left = (left + 8) + "px";
      close.style.top = (top + 8) + "px";
    }
    ["bowl", "pan", "oven", "plate"].forEach(function (name) {
      var s = SPOTS[name];
      var img = document.getElementById("dish-" + name);
      var w = Math.max(72, pic.h * 0.16);
      img.style.width = w + "px";
      img.style.left = (pic.ox + s.ax * pic.dw - w * 0.5) + "px";
      img.style.top = (pic.oy + s.ay * pic.dh - w * 0.45) + "px";
    });
    var steam = document.getElementById("steam");
    steam.style.left = (pic.ox + 0.70 * pic.dw) + "px";
    steam.style.top = (pic.oy + 0.42 * pic.dh) + "px";
    var glow = document.getElementById("glow");
    glow.style.left = (pic.ox + 0.72 * pic.dw) + "px";
    glow.style.top = (pic.oy + 0.64 * pic.dh) + "px";
    glow.style.width = (pic.dw * 0.08) + "px";
    glow.style.height = (pic.dh * 0.1) + "px";
    placeKath();
  }

  function layoutScene() {
    var scene = document.getElementById("scene");
    sceneBox = { width: scene.clientWidth, height: scene.clientHeight };
    if (rig) rig.resize();
    syncWorld();
  }

  function playActionSound(action, id, station) {
    if (id === "carrot" || id === "tomato" || action === "chop" || action === "crack") chopSound();
    if (station === "pan") sizzle();
    if (action === "yuck") { blip(196, 0, 0.18, "sawtooth", 0.04); blip(140, 0.12, 0.22, "square", 0.035); }
    else if (action === "yum") { blip(660, 0, 0.14, "triangle", 0.08); blip(880, 0.12, 0.18, "triangle", 0.06); }
    else if (action === "bake") ding();
    else if (action === "flip") blip(520, 0.08, 0.1, "triangle", 0.05);
    else if (action === "stir" || action === "chop") { blip(320, 0, 0.08, "triangle", 0.04); blip(280, 0.12, 0.08, "triangle", 0.03); }
  }

  function dropOn(stationName, id) {
    bins[stationName].push(id);
    if (bins[stationName].length > 8) bins[stationName].shift();
    paintStation(stationName);
    var action = reactionFor(bins[stationName], stationName);
    if ((id === "carrot" || id === "tomato") && action === "stir") action = "chop";
    goTo(stationName, action);
    ensureAudio();
    if (rig) rig.burst(stationName === "oven" ? "sparkle" : "steam");
  }

  function buildBar() {
    var bar = document.getElementById("bar");
    ING.forEach(function (item) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ing";
      b.dataset.id = item.id;
      b.innerHTML = '<img src="assets/ingredients/' + item.id + '.png" alt="">' + "<span>" + item.name + "</span>";
      bar.appendChild(b);
    });
  }

  function buildCards() {
    var box = document.getElementById("cards");
    RECIPES.forEach(function (r) {
      var card = document.createElement("div");
      card.className = "card";
      var pics = r.steps.map(function (id) {
        return '<img src="assets/ingredients/' + id + '.png" alt="' + id + '">';
      }).join("");
      card.innerHTML = "<b>" + r.name + "</b>" + pics + '<img src="' + DISH_SRC[r.dish] + '" alt="">';
      box.appendChild(card);
    });
  }

  function startMusic() {
    ensureAudio().then(function () {
      stopMusic();
      var notes = [523, 587, 659, 784, 880, 784, 659, 587, 523, 659, 784, 659];
      notes.forEach(function (freq, i) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = "triangle";
        o.frequency.value = freq;
        o.connect(g);
        g.connect(audioCtx.destination);
        var t0 = audioCtx.currentTime + i * 0.32;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.045, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        o.start(t0);
        o.stop(t0 + 0.32);
        musicNodes.push(o);
      });
      if (musicOn) setTimeout(startMusic, notes.length * 320 + 200);
    });
  }
  function stopMusic() {
    musicNodes.forEach(function (o) { try { o.stop(); } catch (e) {} });
    musicNodes = [];
  }

  function placeKath() {
    if (!rig || !rig.meta) return;
    var pic = pictureBox();
    if (!pic) return;
    rig.place(pic.ox + kathX * pic.dw, pic.oy + 0.92 * pic.dh, pic.h * 0.60);
  }

  function tick(now) {
    var dt = lastTick ? Math.min(0.034, (now - lastTick) / 1000) : 0.016;
    lastTick = now;
    var dx = targetX - kathX;
    if (Math.abs(dx) > 0.004) {
      kathX += dx * (1 - Math.exp(-dt * 5.5));
      if (rig && rig.mood !== "walk") rig.setMood("walk");
    } else if (pending && rig) {
      kathX = targetX;
      var action = pending.action;
      var id = pending.id;
      var station = pending.name;
      pending = null;
      rig.setMood(action === "chop" ? "stir" : action);
      say(action);
      playActionSound(action, id, station);
      if (action === "yum" || action === "bake" || action === "flip" || action === "yuck") rig.burst("sparkle");
      if (action === "stir" || action === "flip" || action === "crack" || action === "chop") rig.burst("steam");
    } else if (rig && rig.mood === "walk") {
      rig.setMood("idle");
    }
    var cam = camSize();
    if (cam) {
      var goal = desiredPan(cam);
      panX += (goal - panX) * (1 - Math.exp(-dt * 4.2));
    }
    syncWorld();
    requestAnimationFrame(tick);
  }

  var ghost = document.getElementById("ghost");
  document.getElementById("bar").addEventListener("pointerdown", function (e) {
    var ing = e.target.closest(".ing");
    if (!ing) return;
    e.preventDefault();
    drag = { id: ing.dataset.id, pid: e.pointerId };
    ghost.innerHTML = '<img src="assets/ingredients/' + drag.id + '.png" alt="">';
    ghost.style.display = "block";
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
    try { ing.setPointerCapture(e.pointerId); } catch (err) {}
  });
  document.getElementById("bar").addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    ghost.style.display = "none";
    var station = stationAt(e.clientX, e.clientY);
    if (station) {
      pending = pending || {};
      dropOn(station.dataset.station, drag.id);
      if (pending) pending.id = drag.id;
    } else setNote("Pop it on the bowl, the pan, the oven, or the plate");
    drag = null;
  }
  document.getElementById("bar").addEventListener("pointerup", endDrag);
  document.getElementById("bar").addEventListener("pointercancel", endDrag);

  function openFridge() {
    document.getElementById("fridge-open").classList.add("open");
    document.getElementById("fridge-close").classList.add("show");
    targetX = SPOTS.fridge.stand;
    focusName = "fridge";
    if (rig) rig.setMood("surprise");
    ensureAudio();
    blip(440, 0, 0.08, "triangle", 0.05);
    blip(660, 0.1, 0.12, "sine", 0.04);
    setNote("The fridge is open!");
  }
  function stationAt(x, y) {
    var list = document.elementsFromPoint(x, y);
    for (var i = 0; i < list.length; i++) {
      var spot = list[i].closest && list[i].closest("[data-station]");
      if (spot && spot.style.visibility !== "hidden" && !spot.hidden) return spot;
    }
    return null;
  }
  document.getElementById("fridge").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    openFridge();
  });
  ["peek-left", "peek-right"].forEach(function (id) {
    document.getElementById(id).addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      var name = this.dataset.goto;
      if (!name || !SPOTS[name]) return;
      targetX = SPOTS[name].stand != null ? SPOTS[name].stand : targetX;
      focusName = name;
      if (name === "fridge") openFridge();
      else if (rig) rig.setMood("walk");
    });
  });
  document.getElementById("fridge-close").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    document.getElementById("fridge-open").classList.remove("open");
    document.getElementById("fridge-close").classList.remove("show");
    setNote("");
  });
  document.getElementById("garden").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    if (rig) { rig.setMood("pat"); rig.burst("sparkle"); }
    setNote("Hello, garden");
  });
  document.getElementById("shelf").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    ensureAudio();
    blip(990, 0, 0.08, "triangle", 0.05);
    blip(1320, 0.09, 0.1, "sine", 0.04);
    if (rig) rig.setMood("giggle");
    setNote("Ting! The whisks!");
  });

  document.getElementById("bookbtn").addEventListener("click", function () {
    document.getElementById("recipes").classList.add("open");
  });
  document.getElementById("closebook").addEventListener("click", function () {
    document.getElementById("recipes").classList.remove("open");
  });
  document.getElementById("recipes").addEventListener("pointerdown", function (e) {
    if (e.target.id === "recipes") document.getElementById("recipes").classList.remove("open");
  });
  document.getElementById("music").addEventListener("click", function () {
    musicOn = !musicOn;
    this.textContent = musicOn ? "Quiet" : "Music";
    this.setAttribute("aria-pressed", musicOn ? "true" : "false");
    if (musicOn) startMusic();
    else stopMusic();
  });

  document.getElementById("scene").addEventListener("pointerdown", function (e) {
    if (!rig || e.target.closest("button, a, #fridge-open, #fridge-close")) return;
    var canvas = document.getElementById("kath");
    var r = canvas.getBoundingClientRect();
    var zone = rig.zoneAt(e.clientX - r.left, e.clientY - r.top);
    if (!zone) {
      var under = document.elementsFromPoint(e.clientX, e.clientY);
      for (var i = 0; i < under.length; i++) {
        var spot = under[i].closest && under[i].closest(".spot");
        if (spot && spot.style.visibility !== "hidden") {
          spot.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
          break;
        }
      }
      return;
    }
    ensureAudio();
    if (zone === "tummy" || zone === "head") { rig.setMood("giggle"); rig.burst("sparkle"); blip(700, 0, 0.1, "triangle", 0.08); blip(880, 0.1, 0.12, "triangle", 0.06); }
    else if (zone === "feet") { rig.setMood("jump"); blip(320, 0, 0.08, "sine", 0.05); blip(640, 0.08, 0.14, "triangle", 0.08); }
    else rig.setMood("surprise");
  });

  ["bowl", "pan", "oven", "plate"].forEach(function (name) {
    document.getElementById(name).addEventListener("pointerdown", function (e) {
      if (drag) return;
      if (!bins[name].length) {
        setNote("Drag a picture onto me");
        return;
      }
      e.stopPropagation();
      goTo(name, reactionFor(bins[name], name));
    });
  });

  buildBar();
  buildCards();
  var canvas = document.getElementById("kath");
  rig = new Kathleen(canvas);
  window.__kathleen = rig;
  rig.load("assets/poses/").then(function () {
    rig.resize();
    rig.start();
    layoutScene();
    requestAnimationFrame(tick);
  }).catch(function () {
    setNote("Kathleen is still getting ready. Please refresh.");
  });
  window.addEventListener("resize", function () {
    if (rig) rig.resize();
    layoutScene();
  });
})();
