/* On-device chipmunk pitch. Playback rate stays 1.
   The samples themselves are resampled into the AudioContext rate,
   so an iOS mismatch between 48k and 44.1k cannot invert the pitch. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.KathleenVoice = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : null), function () {
  var SEMITONES = 9;

  function pitchRatio(semitones) {
    return Math.pow(2, (semitones == null ? SEMITONES : semitones) / 12);
  }

  function pitchUp(samples, inputRate, contextRate, semitones) {
    var ratio = pitchRatio(semitones);
    var inRate = inputRate > 0 ? inputRate : contextRate;
    var outRate = contextRate > 0 ? contextRate : inRate;
    var advance = (inRate * ratio) / outRate;
    var outLen = Math.max(1, Math.floor((samples.length - 1) / advance));
    var out = new Float32Array(outLen);
    var n = samples.length;
    for (var i = 0; i < outLen; i++) {
      var src = i * advance;
      var i0 = src | 0;
      var i1 = i0 + 1 < n ? i0 + 1 : i0;
      var f = src - i0;
      out[i] = samples[i0] * (1 - f) + samples[i1] * f;
    }
    return {
      samples: out,
      ratio: ratio,
      semitones: semitones == null ? SEMITONES : semitones,
      inputRate: inRate,
      contextRate: outRate,
      advance: advance
    };
  }

  function measureHz(samples, rate) {
    var prev = 0;
    var crosses = 0;
    var first = -1;
    var last = 0;
    for (var i = 1; i < samples.length; i++) {
      if (samples[i - 1] <= 0 && samples[i] > 0) {
        if (first < 0) first = i;
        last = i;
        crosses++;
      }
      prev = samples[i];
    }
    if (crosses < 2 || first < 0) return 0;
    return ((crosses - 1) * rate) / (last - first);
  }

  function tone(freq, rate, seconds) {
    var n = Math.floor(rate * seconds);
    var data = new Float32Array(n);
    for (var i = 0; i < n; i++) data[i] = Math.sin(2 * Math.PI * freq * i / rate);
    return data;
  }

  return {
    SEMITONES: SEMITONES,
    pitchRatio: pitchRatio,
    pitchUp: pitchUp,
    measureHz: measureHz,
    tone: tone
  };
});
