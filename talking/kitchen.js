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
  var sceneBox = null;
  var SPOTS = {
    fridge: { x: 0.01, y: 0.16, w: 0.22, h: 0.66, ax: 0.11, ay: 0.42, stand: 0.30 },
    bowl: { x: 0.24, y: 0.50, w: 0.12, h: 0.12, ax: 0.26, ay: 0.53, stand: 0.40 },
    pan: { x: 0.64, y: 0.45, w: 0.16, h: 0.12, ax: 0.76, ay: 0.48, stand: 0.56 },
    oven: { x: 0.66, y: 0.57, w: 0.18, h: 0.26, ax: 0.78, ay: 0.74, stand: 0.56 },
    plate: { x: 0.84, y: 0.48, w: 0.14, h: 0.16, ax: 0.91, ay: 0.55, stand: 0.70 },
    shelf: { x: 0.72, y: 0.08, w: 0.20, h: 0.18, ax: 0.84, ay: 0.13, stand: 0.56 },
    garden: { x: 0.34, y: 0.06, w: 0.26, h: 0.36, stand: 0.48 }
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
    pending = { action: action, name: stationName };
  }

  function pictureBox() {
    if (!sceneBox || sceneBox.width < 2) return null;
    var scale = Math.min(sceneBox.width / IMG_W, sceneBox.height / IMG_H);
    var dw = IMG_W * scale;
    var dh = IMG_H * scale;
    return { ox: (sceneBox.width - dw) / 2, oy: sceneBox.height - dh, dw: dw, dh: dh };
  }

  function layoutScene() {
    var scene = document.getElementById("scene");
    sceneBox = scene.getBoundingClientRect();
    var pic = pictureBox();
    if (!pic) return;
    Object.keys(SPOTS).forEach(function (name) {
      var s = SPOTS[name];
      var el = document.getElementById(name);
      if (!el) return;
      var left = pic.ox + s.x * pic.dw;
      var top = pic.oy + s.y * pic.dh;
      el.style.left = left + "px";
      el.style.top = top + "px";
      el.style.width = (s.w * pic.dw) + "px";
      el.style.height = (s.h * pic.dh) + "px";
      var span = el.querySelector("span");
      if (span && s.ax != null) {
        span.style.left = (pic.ox + s.ax * pic.dw - left) + "px";
        span.style.top = (pic.oy + s.ay * pic.dh - top) + "px";
      }
    });
    ["bowl", "pan", "oven", "plate"].forEach(function (name) {
      var s = SPOTS[name];
      var img = document.getElementById("dish-" + name);
      var w = Math.max(64, pic.dw * 0.11);
      img.style.width = w + "px";
      img.style.left = (pic.ox + s.ax * pic.dw - w * 0.5) + "px";
      img.style.top = (pic.oy + s.ay * pic.dh - w * 0.35) + "px";
    });
    var steam = document.getElementById("steam");
    steam.style.left = (pic.ox + 0.70 * pic.dw) + "px";
    steam.style.top = (pic.oy + 0.40 * pic.dh) + "px";
    var glow = document.getElementById("glow");
    glow.style.left = (pic.ox + 0.70 * pic.dw) + "px";
    glow.style.top = (pic.oy + 0.64 * pic.dh) + "px";
    glow.style.width = (pic.dw * 0.1) + "px";
    glow.style.height = (pic.dh * 0.1) + "px";
    placeKath();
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
    rig.place(pic.ox + kathX * pic.dw, pic.oy + 0.90 * pic.dh, pic.dh * 0.8);
  }

  function tick(now) {
    var dt = lastTick ? Math.min(0.034, (now - lastTick) / 1000) : 0.016;
    lastTick = now;
    var dx = targetX - kathX;
    if (Math.abs(dx) > 0.006) {
      kathX += dx * (1 - Math.exp(-dt * 6));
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
    placeKath();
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
    var under = document.elementFromPoint(e.clientX, e.clientY);
    var station = under && under.closest("[data-station]");
    if (station) {
      pending = pending || {};
      dropOn(station.dataset.station, drag.id);
      if (pending) pending.id = drag.id;
    } else setNote("Pop it on the bowl, the pan, the oven, or the plate");
    drag = null;
  }
  document.getElementById("bar").addEventListener("pointerup", endDrag);
  document.getElementById("bar").addEventListener("pointercancel", endDrag);

  document.getElementById("fridge").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    document.getElementById("fridge-open").classList.add("open");
    targetX = 0.16;
    if (rig) rig.setMood("surprise");
    ensureAudio();
    blip(440, 0, 0.08, "triangle", 0.05);
    blip(660, 0.1, 0.12, "sine", 0.04);
    setNote("The fridge is open!");
  });
  document.getElementById("fridge-close").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    document.getElementById("fridge-open").classList.remove("open");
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
    if (!rig || e.target.closest("button, a, #fridge-open")) return;
    var canvas = document.getElementById("kath");
    var r = canvas.getBoundingClientRect();
    var zone = rig.zoneAt(e.clientX - r.left, e.clientY - r.top);
    if (!zone) return;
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
