/* Kathleen's Kitchen. Free play. No timers, no fail states.
   Sounds are made on the device. Nothing is uploaded. */
(function () {
  "use strict";

  var ING = [
    { id:"egg", name:"Egg", tags:["mix"] },
    { id:"milk", name:"Milk", tags:["mix","wet"] },
    { id:"flour", name:"Flour", tags:["mix"] },
    { id:"butter", name:"Butter", tags:["mix"] },
    { id:"sugar", name:"Sugar", tags:["sweet"] },
    { id:"choc", name:"Chocolate", tags:["sweet"] },
    { id:"berry", name:"Berry", tags:["sweet","top"] },
    { id:"sprinkles", name:"Sprinkles", tags:["sweet","top"] },
    { id:"honey", name:"Honey", tags:["sweet","top"] },
    { id:"cheese", name:"Cheese", tags:["savory"] },
    { id:"tomato", name:"Tomato", tags:["savory"] },
    { id:"banana", name:"Banana", tags:["sweet"] },
    { id:"fish", name:"Fish", tags:["silly"] },
    { id:"carrot", name:"Carrot", tags:["silly"] }
  ];
  var BY = {};
  ING.forEach(function (i) { BY[i.id] = i; });

  var RECIPES = [
    { name:"Fairy cakes", steps:["flour","egg","sugar","milk"], place:"oven", dish:"cake" },
    { name:"Pancakes", steps:["flour","egg","milk"], place:"pan", dish:"pancakes" },
    { name:"Pizza", steps:["flour","tomato","cheese"], place:"oven", dish:"pizza" },
    { name:"Cupcakes", steps:["flour","egg","choc","sugar"], place:"oven", dish:"cake" }
  ];

  var bins = { bowl:[], pan:[], oven:[], plate:[] };
  var rig = null;
  var audioCtx = null;
  var musicOn = false;
  var musicNodes = [];
  var kathX = 0.38;
  var targetX = 0.38;
  var pending = null;
  var drag = null;
  var noteTimer = 0;

  function svg(id) {
    var paths = {
      egg:'<ellipse cx="24" cy="26" rx="12" ry="16" fill="#fff6ea" stroke="#e2b56a" stroke-width="2"/><ellipse cx="24" cy="28" rx="5" ry="6" fill="#f2c14b"/>',
      milk:'<path d="M16 10h16l4 8v22a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6V18z" fill="#fff" stroke="#9fd0ea" stroke-width="2"/><rect x="18" y="6" width="12" height="6" rx="2" fill="#d8eef8"/>',
      flour:'<path d="M14 18h20l4 22H10z" fill="#fff" stroke="#e6c36a" stroke-width="2"/><rect x="16" y="12" width="16" height="8" fill="#f7c3d6"/>',
      butter:'<rect x="10" y="18" width="28" height="16" rx="3" fill="#ffe38a" stroke="#e2b56a" stroke-width="2"/>',
      sugar:'<path d="M16 14h16v24H16z" fill="#fff" stroke="#f0a0c0" stroke-width="2"/><circle cx="24" cy="26" r="3" fill="#f7c3d6"/>',
      choc:'<rect x="12" y="14" width="24" height="22" rx="4" fill="#7a4428"/><path d="M12 22h24M24 14v22" stroke="#c48a62" stroke-width="2"/>',
      berry:'<ellipse cx="24" cy="26" rx="12" ry="14" fill="#e23b55"/><circle cx="18" cy="20" r="1.4" fill="#fff"/><circle cx="26" cy="18" r="1.4" fill="#fff"/>',
      sprinkles:'<rect x="8" y="20" width="32" height="14" rx="4" fill="#fff" stroke="#e6c36a"/><path d="M14 24h4M22 28h6M30 23h4" stroke="#e56b93" stroke-width="3"/>',
      honey:'<path d="M18 8h12v6l6 26H12L18 14z" fill="#f2c14b" stroke="#c9844a" stroke-width="2"/>',
      cheese:'<path d="M8 34 L24 10 L40 34z" fill="#ffe38a" stroke="#e2b56a" stroke-width="2"/><circle cx="22" cy="26" r="2" fill="#f0c48a"/>',
      tomato:'<circle cx="24" cy="26" r="14" fill="#e23b3b"/><path d="M24 10c2 4 6 4 8 2" fill="none" stroke="#5aaa4a" stroke-width="2"/>',
      banana:'<path d="M12 30c8-18 20-18 26-4" fill="none" stroke="#f2d04b" stroke-width="8" stroke-linecap="round"/>',
      fish:'<ellipse cx="22" cy="26" rx="14" ry="8" fill="#7ec8e3"/><path d="M34 26 l8-8 v16z" fill="#5aa0c8"/>',
      carrot:'<path d="M30 14 L14 38" stroke="#e67a2e" stroke-width="8" stroke-linecap="round"/><path d="M28 12c4-4 8 0 6 4" fill="#5aaa4a"/>'
    };
    return '<svg viewBox="0 0 48 48" aria-hidden="true">' + (paths[id] || "") + "</svg>";
  }

  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") return audioCtx.resume();
    return Promise.resolve();
  }

  function blip(freq, when, dur, type, gain) {
    if (!audioCtx) return;
    var t0 = audioCtx.currentTime + (when || 0);
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type || "triangle";
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.1, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function setNote(text) {
    var n = document.getElementById("note");
    n.textContent = text || "";
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(function () { n.textContent = ""; }, 1600);
  }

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

  function dishSvg(kind, ids) {
    if (kind === "pizza") {
      return '<svg viewBox="0 0 72 52"><ellipse cx="36" cy="30" rx="30" ry="16" fill="#f2c14b" stroke="#c9844a"/><ellipse cx="36" cy="30" rx="22" ry="11" fill="#e23b3b"/><circle cx="28" cy="28" r="3" fill="#fff6ea"/><circle cx="40" cy="32" r="3" fill="#fff6ea"/><circle cx="34" cy="36" r="2" fill="#7a4428"/></svg>';
    }
    if (kind === "pancakes") {
      return '<svg viewBox="0 0 72 52"><ellipse cx="36" cy="34" rx="22" ry="8" fill="#e2a85e"/><ellipse cx="36" cy="28" rx="20" ry="7" fill="#f0c48a"/><ellipse cx="36" cy="22" rx="16" ry="6" fill="#ffe38a"/><circle cx="36" cy="18" r="3" fill="#e23b55"/></svg>';
    }
    if (kind === "cake") {
      return '<svg viewBox="0 0 72 52"><path d="M16 28h40v14H16z" fill="#f7c3d6" stroke="#e56b93"/><path d="M14 28c4-8 10-8 14 0 4-8 10-8 14 0 4-8 10-8 14 0" fill="#fff"/><circle cx="24" cy="24" r="3" fill="#e23b55"/><rect x="34" y="12" width="4" height="12" fill="#f2c14b"/></svg>';
    }
    if (kind === "silly") {
      return '<svg viewBox="0 0 72 52"><ellipse cx="36" cy="30" rx="24" ry="14" fill="#b7e3a1" stroke="#5aaa4a"/><circle cx="28" cy="28" r="3" fill="#4a2c38"/><circle cx="44" cy="28" r="3" fill="#4a2c38"/><path d="M28 36c4 4 12 4 16 0" fill="none" stroke="#4a2c38" stroke-width="2"/></svg>';
    }
    var dots = ids.slice(0, 4).map(function (id, i) {
      var colors = { egg:"#fff", milk:"#d8eef8", flour:"#fff6ea", berry:"#e23b55", fish:"#7ec8e3", carrot:"#e67a2e", choc:"#7a4428", cheese:"#ffe38a", tomato:"#e23b3b", banana:"#f2d04b", honey:"#f2c14b", sugar:"#fff", butter:"#ffe38a", sprinkles:"#e56b93" };
      return '<circle cx="' + (22 + (i % 3) * 14) + '" cy="' + (24 + (i > 2 ? 10 : 0)) + '" r="6" fill="' + (colors[id] || "#f7c3d6") + '" stroke="#e6c36a"/>';
    }).join("");
    return '<svg viewBox="0 0 72 52"><ellipse cx="36" cy="32" rx="26" ry="12" fill="#fff" stroke="#e6c36a" stroke-width="2"/>' + dots + "</svg>";
  }

  function paintStation(name) {
    var el = document.getElementById(name);
    var ids = bins[name];
    var kind = dishOf(ids);
    var dish = el.querySelector(".dish");
    dish.innerHTML = ids.length ? dishSvg(kind, ids) : "";
    el.classList.toggle("on", ids.length > 0);
  }

  function reactionFor(ids, station) {
    var kind = dishOf(ids);
    if (kind === "silly") return "yuck";
    if (station === "oven") return "bake";
    if (has(ids, "egg") && ids.length === 1) return "crack";
    if (station === "bowl" && has(ids, "flour")) return "whisk";
    if (station === "pan" || station === "bowl") return "stir";
    if (station === "plate") return kind === "silly" ? "yuck" : "yum";
    return "yum";
  }

  function say(action) {
    if (action === "yuck") setNote("Hee hee! Silly food!");
    else if (action === "yum") setNote("Yum!");
    else if (action === "bake") setNote("Into the oven!");
    else if (action === "crack") setNote("Crack!");
    else if (action === "whisk") setNote("Whisk whisk!");
    else if (action === "stir") setNote("Stir stir!");
    else if (action === "chop") setNote("Chop chop!");
  }

  function goTo(stationName, action) {
    var el = document.getElementById(stationName);
    targetX = parseFloat(el.dataset.x);
    pending = { action: action, name: stationName };
  }

  function dropOn(stationName, id) {
    bins[stationName].push(id);
    if (bins[stationName].length > 8) bins[stationName].shift();
    paintStation(stationName);
    var action = reactionFor(bins[stationName], stationName);
    goTo(stationName, action);
    ensureAudio();
    if (id === "egg") blip(520, 0, 0.08, "square", 0.05);
    else blip(640, 0, 0.1, "sine", 0.08);
  }

  function buildBar() {
    var bar = document.getElementById("bar");
    ING.forEach(function (item) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ing";
      b.dataset.id = item.id;
      b.innerHTML = svg(item.id) + "<span>" + item.name + "</span>";
      bar.appendChild(b);
    });
  }

  function buildCards() {
    var box = document.getElementById("cards");
    RECIPES.forEach(function (r) {
      var card = document.createElement("div");
      card.className = "card";
      var pics = r.steps.map(function (id) { return svg(id); }).join("");
      card.innerHTML = "<b>" + r.name + "</b>" + pics + "<span>→</span>" + dishSvg(r.dish, r.steps);
      box.appendChild(card);
    });
  }

  function flash(id) {
    var el = document.getElementById(id);
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  function startMusic() {
    ensureAudio().then(function () {
      stopMusic();
      var notes = [523, 587, 659, 784, 659, 587, 523, 784];
      notes.forEach(function (freq, i) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = "triangle";
        o.frequency.value = freq;
        g.gain.value = 0.0001;
        o.connect(g);
        g.connect(audioCtx.destination);
        var t0 = audioCtx.currentTime + i * 0.28;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        o.start(t0);
        o.stop(t0 + 0.28);
        musicNodes.push(o);
      });
      if (musicOn) setTimeout(startMusic, 2300);
    });
  }
  function stopMusic() {
    musicNodes.forEach(function (o) { try { o.stop(); } catch (e) {} });
    musicNodes = [];
  }

  function placeKath() {
    if (!rig || !rig.meta) return;
    var scene = document.getElementById("scene");
    var r = scene.getBoundingClientRect();
    rig.place(r.width * kathX, r.height * 0.64, Math.min(r.height * 0.56, r.width * 0.36));
  }

  function tick() {
    var dx = targetX - kathX;
    if (Math.abs(dx) > 0.012) {
      kathX += dx * 0.12;
      if (rig && rig.mood === "idle") rig.setMood("walk");
    } else if (rig && rig.mood === "walk") {
      kathX = targetX;
      rig.setMood("idle");
      if (pending) {
        var action = pending.action;
        pending = null;
        rig.setMood(action);
        say(action);
        if (action === "yuck") { blip(180, 0, 0.2, "sawtooth", 0.05); blip(140, 0.12, 0.2, "square", 0.04); }
        else if (action === "yum") { blip(660, 0, 0.15, "triangle", 0.1); blip(880, 0.12, 0.18, "triangle", 0.08); }
        else if (action === "bake") { blip(523, 0.2, 0.2, "sine", 0.1); blip(784, 0.35, 0.25, "triangle", 0.08); }
        else if (action === "crack") blip(300, 0, 0.08, "square", 0.08);
        else blip(700, 0, 0.1, "sine", 0.07);
      }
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
    ghost.innerHTML = svg(drag.id);
    ghost.style.display = "block";
    ghost.style.left = e.clientX + "px";
    ghost.style.top = e.clientY + "px";
    ing.setPointerCapture(e.pointerId);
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
    if (station) dropOn(station.dataset.station, drag.id);
    else setNote("Pop it in the bowl, pan, oven, or plate");
    drag = null;
  }
  document.getElementById("bar").addEventListener("pointerup", endDrag);
  document.getElementById("bar").addEventListener("pointercancel", endDrag);

  document.getElementById("kettle").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    ensureAudio();
    flash("steam");
    blip(880, 0, 0.4, "sine", 0.06);
    blip(990, 0.15, 0.35, "sine", 0.04);
    if (rig) rig.setMood("surprise");
    setNote("The kettle sings!");
  });
  document.getElementById("toaster").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    ensureAudio();
    flash("toast");
    blip(220, 0, 0.08, "square", 0.08);
    blip(540, 0.1, 0.12, "triangle", 0.1);
    if (rig) rig.setMood("giggle");
    setNote("Toast!");
  });
  document.getElementById("sink").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    flash("bubbles");
    ensureAudio();
    blip(600, 0, 0.1, "sine", 0.05);
    blip(720, 0.08, 0.1, "sine", 0.05);
    setNote("Bubbles!");
  });
  document.getElementById("flower").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    e.currentTarget.style.transform = "rotate(" + (20 + Math.random() * 40) + "deg)";
    if (rig) rig.setMood("pat");
    setNote("Hello, flower");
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
    this.textContent = musicOn ? "Music on" : "Music";
    if (musicOn) startMusic();
    else stopMusic();
  });

  document.getElementById("scene").addEventListener("pointerdown", function (e) {
    if (!rig || e.target.closest("button, .station, a")) return;
    var canvas = document.getElementById("kath");
    var r = canvas.getBoundingClientRect();
    var zone = rig.zoneAt(e.clientX - r.left, e.clientY - r.top);
    if (!zone) return;
    ensureAudio();
    if (zone === "tummy") { rig.setMood("giggle"); blip(700, 0, 0.1, "triangle", 0.1); blip(880, 0.1, 0.12, "triangle", 0.08); }
    else if (zone === "head") rig.setMood("pat");
    else rig.setMood("surprise");
  });

  ["bowl", "pan", "oven", "plate"].forEach(function (name) {
    document.getElementById(name).addEventListener("pointerdown", function () {
      if (!bins[name].length) {
        setNote("Drag a picture onto me");
        return;
      }
      var action = name === "plate" || name === "oven" ? reactionFor(bins[name], name) : "yum";
      goTo(name, action);
    });
  });

  buildBar();
  buildCards();
  var canvas = document.getElementById("kath");
  rig = new Kathleen(canvas);
  window.__kathleen = rig;
  rig.load("assets/parts/").then(function () {
    rig.resize();
    rig.start();
    placeKath();
    requestAnimationFrame(tick);
  });
  window.addEventListener("resize", function () {
    if (rig) rig.resize();
    placeKath();
  });
})();
