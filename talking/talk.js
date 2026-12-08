/* Talking Kathleen. The microphone stays on this device.
   Nothing is uploaded, saved, or sent anywhere. */
(function () {
  "use strict";

  var rig = null;
  var audioCtx = null;
  var stream = null;
  var recNode = null;
  var recording = false;
  var talking = false;
  var chunks = [];
  var playing = null;
  var lastTouch = performance.now();
  var yawned = false;
  var recStarted = 0;
  var heardSpeech = false;
  var quietFor = 0;
  var maxTimer = 0;
  var inputRate = 0;
  var lastVoice = null;
  var autoListen = false;
  var debugOn = /[?&]debug=1/.test(location.search);
  var pointerStart = null;

  var stage = document.getElementById("stage");
  var canvas = document.getElementById("kath");
  var micBtn = document.getElementById("mic");
  var micLabel = document.getElementById("mic-label");
  var gate = document.getElementById("gate");
  var playBtn = document.getElementById("play");
  var danceBtn = document.getElementById("dance");
  var hiBtn = document.getElementById("hi");

  function poke() {
    lastTouch = performance.now();
    yawned = false;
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

  function tone(kind) {
    if (!audioCtx) return;
    var t0 = audioCtx.currentTime;
    function blip(freq, when, dur, type, gain) {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = type || "triangle";
      o.frequency.setValueAtTime(freq, t0 + when);
      g.gain.setValueAtTime(0.0001, t0 + when);
      g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + when + dur);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t0 + when);
      o.stop(t0 + when + dur + 0.02);
    }
    if (kind === "giggle") {
      blip(620, 0, 0.12, "triangle", 0.14);
      blip(740, 0.1, 0.12, "triangle", 0.12);
      blip(880, 0.2, 0.14, "triangle", 0.1);
    } else if (kind === "pat") {
      blip(520, 0, 0.18, "sine", 0.08);
    } else if (kind === "surprise") {
      blip(440, 0, 0.16, "square", 0.06);
      blip(660, 0.05, 0.2, "sine", 0.1);
    } else if (kind === "yawn") {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(320, t0);
      o.frequency.exponentialRampToValueAtTime(180, t0 + 0.7);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t0);
      o.stop(t0 + 0.85);
    } else if (kind === "dance" || kind === "twirl") {
      [0, 0.12, 0.24, 0.36, 0.5].forEach(function (when, i) {
        blip([523, 659, 784, 988, 784][i], when, 0.16, "triangle", 0.08);
      });
    } else if (kind === "jump") {
      blip(320, 0, 0.08, "sine", 0.06);
      blip(640, 0.08, 0.16, "triangle", 0.1);
      blip(420, 0.28, 0.1, "sine", 0.06);
    }
  }

  function react(zone) {
    if (recording || talking) return;
    if (rig.mood !== "idle" && rig.mood !== "walk" && rig.mood !== "listen") return;
    poke();
    ensureAudio();
    if (zone === "tummy" || zone === "head") {
      rig.setMood("giggle");
      tone("giggle");
      burst(canvas, zone === "head" ? "#f2c14b" : "#e85d84", zone === "head" ? "✦" : "♥");
    } else if (zone === "feet") {
      rig.setMood("jump");
      tone("jump");
    } else if (zone === "twirl") {
      rig.setMood("twirl");
      tone("twirl");
      burst(canvas, "#f2c14b", "✦");
    } else {
      rig.setMood("surprise");
      tone("surprise");
    }
  }

  function burst(from, color, glyph) {
    var layer = document.getElementById("fx");
    var r = from.getBoundingClientRect();
    for (var i = 0; i < 8; i++) {
      var s = document.createElement("span");
      s.className = "spark";
      s.textContent = glyph;
      s.style.color = color;
      s.style.left = (r.left + r.width * (0.35 + Math.random() * 0.3)) + "px";
      s.style.top = (r.top + r.height * 0.42) + "px";
      s.style.setProperty("--dx", ((Math.random() - 0.5) * 120) + "px");
      layer.appendChild(s);
      (function (node) {
        setTimeout(function () { node.remove(); }, 900);
      })(s);
    }
  }

  function setupMic() {
    if (stream) return Promise.resolve(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.resolve(false);
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    }).then(function (s) {
      stream = s;
      var src = audioCtx.createMediaStreamSource(s);
      var gain = audioCtx.createGain();
      gain.gain.value = 0;
      recNode = audioCtx.createScriptProcessor(4096, 1, 1);
      recNode.onaudioprocess = function (e) {
        if (!recording) return;
        var data = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(data));
        var sum = 0;
        for (var i = 0; i < data.length; i++) sum += data[i] * data[i];
        var rms = Math.sqrt(sum / data.length);
        var dt = data.length / audioCtx.sampleRate;
        inputRate = e.inputBuffer.sampleRate || audioCtx.sampleRate;
        if (rms > 0.018) {
          heardSpeech = true;
          quietFor = 0;
          rig.setMood("listen");
        } else if (heardSpeech) {
          quietFor += dt;
          if (quietFor > 0.55) stopRec();
        }
      };
      src.connect(recNode);
      recNode.connect(gain);
      gain.connect(audioCtx.destination);
      return true;
    }).catch(function () { return false; });
  }

  function playBuffer(buffer) {
    if (playing) {
      try { playing.stop(); } catch (e) {}
    }
    var src = audioCtx.createBufferSource();
    var filter = audioCtx.createBiquadFilter();
    filter.type = "highshelf";
    filter.frequency.value = 1600;
    filter.gain.value = 5;
    var shape = audioCtx.createWaveShaper();
    var curve = new Float32Array(64);
    for (var i = 0; i < 64; i++) {
      var x = (i / 32) - 1;
      curve[i] = Math.tanh(x * 1.4);
    }
    shape.curve = curve;
    var analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.buffer = buffer;
    src.playbackRate.value = 1;
    src.connect(shape);
    shape.connect(filter);
    filter.connect(analyser);
    analyser.connect(audioCtx.destination);
    talking = true;
    playing = src;
    rig.setMood("talk");
    var amp = new Uint8Array(analyser.fftSize);
    var lastShape = "";
    var lastSwap = 0;
    function drive(now) {
      if (!talking) return;
      analyser.getByteTimeDomainData(amp);
      var sum = 0;
      var crosses = 0;
      var prev = 0;
      for (var i = 0; i < amp.length; i++) {
        var v = (amp[i] - 128) / 128;
        sum += v * v;
        if ((v > 0 && prev <= 0) || (v < 0 && prev >= 0)) crosses++;
        prev = v;
      }
      var rms = Math.sqrt(sum / amp.length);
      var open = Math.max(0, Math.min(1, (rms - 0.02) / 0.16));
      rig.setMouth(open);
      var shapeName = open > 0.62 ? "ah" : open > 0.28 ? "ee" : open > 0.08 ? "mb" : "";
      if (shapeName !== lastShape && now - lastSwap > 70) {
        lastShape = shapeName;
        lastSwap = now;
        rig.setViseme(shapeName);
      }
      requestAnimationFrame(drive);
    }
    src.onended = function () {
      talking = false;
      playing = null;
      rig.setViseme("");
      rig.setMouth(0);
      if (rig.mood === "talk") rig.setMood(autoListen ? "listen" : "idle");
      micLabel.textContent = autoListen ? "Listening…" : "Tap and talk";
      poke();
      if (autoListen) setTimeout(function () { if (!talking && !recording) startRec(); }, 280);
    };
    micLabel.textContent = "Kathleen says…";
    src.start();
    requestAnimationFrame(drive);
  }

  function showDebug() {
    var box = document.getElementById("voice-debug");
    if (!box) return;
    box.hidden = !debugOn;
    if (!debugOn || !lastVoice) return;
    box.textContent = [
      "inputRate " + lastVoice.inputRate,
      "contextRate " + lastVoice.contextRate,
      "semitones +" + lastVoice.semitones,
      "pitchRatio " + lastVoice.ratio.toFixed(4),
      "playbackRate 1"
    ].join("\n");
  }

  function playChunks(list, sampleRate) {
    var total = 0;
    for (var i = 0; i < list.length; i++) total += list[i].length;
    var inRate = inputRate || sampleRate || audioCtx.sampleRate;
    if (total < inRate * 0.15) {
      micLabel.textContent = "I didn't hear — try again";
      rig.setMood("listen");
      setTimeout(function () {
        if (!recording && !talking) {
          micLabel.textContent = autoListen ? "Listening…" : "Tap and talk";
          if (autoListen) startRec();
        }
      }, 900);
      return;
    }
    var joined = new Float32Array(total);
    var offset = 0;
    for (var c = 0; c < list.length; c++) {
      joined.set(list[c], offset);
      offset += list[c].length;
    }
    var shifted = window.KathleenVoice.pitchUp(joined, inRate, audioCtx.sampleRate);
    lastVoice = shifted;
    showDebug();
    var buffer = audioCtx.createBuffer(1, shifted.samples.length, audioCtx.sampleRate);
    buffer.getChannelData(0).set(shifted.samples);
    playBuffer(buffer);
  }

  function helloBuffer() {
    var rate = audioCtx.sampleRate;
    var dur = 0.9;
    var buffer = audioCtx.createBuffer(1, Math.floor(rate * dur), rate);
    var d = buffer.getChannelData(0);
    for (var i = 0; i < d.length; i++) {
      var t = i / rate;
      var env = 0;
      if (t < 0.08) env = t / 0.08;
      else if (t < 0.42) env = 1;
      else if (t < 0.55) env = 0.35;
      else if (t < 0.85) env = 0.9;
      else env = Math.max(0, 1 - (t - 0.85) / 0.05);
      var f = t < 0.5 ? 340 + Math.sin(t * 40) * 30 : 480;
      var vowel = Math.sin(2 * Math.PI * f * t) * 0.55
        + Math.sin(2 * Math.PI * f * 2.1 * t) * 0.2
        + Math.sin(2 * Math.PI * (f * 3.4) * t) * 0.08;
      var breath = (Math.random() * 2 - 1) * (t < 0.07 || (t > 0.48 && t < 0.56) ? 0.25 : 0.04);
      d[i] = (vowel + breath) * env * 0.7;
    }
    return buffer;
  }

  function startRec() {
    if (recording || talking) return;
    poke();
    ensureAudio().then(setupMic).then(function (ok) {
      if (!ok) {
        micLabel.textContent = "Mic is off — tap her instead";
        return;
      }
      chunks = [];
      heardSpeech = false;
      quietFor = 0;
      recording = true;
      recStarted = performance.now();
      micBtn.classList.add("held");
      micLabel.textContent = "Listening…";
      micLabel.classList.add("live");
      rig.setMood("listen");
      rig.setViseme("");
      clearTimeout(maxTimer);
      maxTimer = setTimeout(stopRec, 7000);
    });
  }

  function stopRec() {
    if (!recording) return;
    recording = false;
    clearTimeout(maxTimer);
    micBtn.classList.remove("held");
    micLabel.classList.remove("live");
    rig.setViseme("");
    var taken = chunks;
    chunks = [];
    playChunks(taken, audioCtx.sampleRate);
  }

  function onStageDown(ev) {
    if (ev.target.closest("button, a")) return;
    var pt = ev.changedTouches ? ev.changedTouches[0] : ev;
    pointerStart = { x: pt.clientX, y: pt.clientY, id: ev.pointerId };
  }
  function onStageUp(ev) {
    if (!pointerStart || (ev.pointerId != null && ev.pointerId !== pointerStart.id)) return;
    if (ev.target.closest("button, a")) { pointerStart = null; return; }
    var pt = ev.changedTouches ? ev.changedTouches[0] : ev;
    var dx = pt.clientX - pointerStart.x;
    var dy = pt.clientY - pointerStart.y;
    pointerStart = null;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      react("twirl");
      return;
    }
    if (Math.abs(dx) > 18 || Math.abs(dy) > 18) return;
    var r = canvas.getBoundingClientRect();
    var zone = rig.zoneAt(pt.clientX - r.left, pt.clientY - r.top);
    if (zone) react(zone);
  }

  stage.addEventListener("pointerdown", onStageDown);
  stage.addEventListener("pointerup", onStageUp);
  micBtn.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    e.stopPropagation();
    poke();
    if (recording) stopRec();
    else startRec();
  });
  danceBtn.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    poke();
    ensureAudio();
    rig.setMood("dance");
    tone("dance");
    burst(canvas, "#f2c14b", "✦");
  });
  hiBtn.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    poke();
    ensureAudio().then(function () {
      var raw = helloBuffer();
      var shifted = window.KathleenVoice.pitchUp(raw.getChannelData(0), audioCtx.sampleRate, audioCtx.sampleRate);
      lastVoice = shifted;
      showDebug();
      var buffer = audioCtx.createBuffer(1, shifted.samples.length, audioCtx.sampleRate);
      buffer.getChannelData(0).set(shifted.samples);
      playBuffer(buffer);
    });
  });
  document.getElementById("boo").addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    poke();
    ensureAudio();
    rig.setMood("surprise");
    tone("surprise");
  });

  playBtn.addEventListener("click", function () {
    playBtn.disabled = true;
    ensureAudio().then(function () {
      gate.classList.add("hidden");
      micBtn.disabled = false;
      danceBtn.disabled = false;
      hiBtn.disabled = false;
      document.getElementById("boo").disabled = false;
      autoListen = true;
      micLabel.textContent = "Listening…";
      poke();
      showDebug();
      startRec();
    });
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && recording) stopRec();
  });

  setInterval(function () {
    if (!rig || recording || talking) return;
    if (rig.mood !== "idle") return;
    if (performance.now() - lastTouch > 28000 && !yawned) {
      yawned = true;
      ensureAudio();
      rig.setMood("yawn");
      tone("yawn");
    }
  }, 1000);

  window.addEventListener("resize", function () { if (rig) rig.resize(); });

  rig = new Kathleen(canvas);
  window.__kathleen = rig;
  window.__kathleenRepeat = function (samples, inRate) {
    return ensureAudio().then(function () {
      var shifted = window.KathleenVoice.pitchUp(samples, inRate || audioCtx.sampleRate, audioCtx.sampleRate);
      lastVoice = shifted;
      showDebug();
      var buffer = audioCtx.createBuffer(1, shifted.samples.length, audioCtx.sampleRate);
      buffer.getChannelData(0).set(shifted.samples);
      playBuffer(buffer);
      return {
        ratio: shifted.ratio,
        inputRate: shifted.inputRate,
        contextRate: shifted.contextRate,
        outHz: window.KathleenVoice.measureHz(shifted.samples, audioCtx.sampleRate)
      };
    });
  };

  window.__kathleenDemo = function (name) {
    ensureAudio().then(function () {
      if (name === "talk") playBuffer(helloBuffer());
      else {
        rig.setMood(name || "giggle");
        if (name === "giggle" || name === "dance" || name === "surprise" || name === "yawn" || name === "pat") {
          tone(name === "pat" ? "pat" : name);
        }
      }
    });
  };

  if (/[?&]play=1/.test(location.search)) {
    gate.classList.add("hidden");
    micBtn.disabled = false;
    danceBtn.disabled = false;
    hiBtn.disabled = false;
    document.getElementById("boo").disabled = false;
    micLabel.textContent = "Tap and talk";
  }
  showDebug();

rig.load("assets/poses/").then(function () {
    rig.resize();
    rig.start();
    document.getElementById("loading").classList.add("hidden");
  }).catch(function () {
    document.getElementById("loading").textContent = "Could not open Kathleen. Please refresh.";
  });
})();
