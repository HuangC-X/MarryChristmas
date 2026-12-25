const MusicBox = {
  ctx: null,
  playing: false,
  timer: null,
  step: 0,
  // 柔和的圣诞八音盒旋律（音高 Hz, 拍长 ms）
  notes: [
    [392.0, 420], [523.25, 420], [523.25, 220], [587.33, 220], [523.25, 220], [493.88, 220],
    [440.0, 420], [440.0, 420], [440.0, 420], [587.33, 420], [587.33, 220], [659.25, 220],
    [587.33, 220], [523.25, 220], [493.88, 420], [392.0, 420], [392.0, 420], [659.25, 420],
    [659.25, 220], [698.46, 220], [659.25, 220], [587.33, 220], [523.25, 420], [440.0, 420],
    [392.0, 220], [392.0, 220], [440.0, 420], [587.33, 420], [493.88, 420], [523.25, 840]
  ],
  playTone(freq, dur) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur / 1000 + 0.45);

    const overGain = this.ctx.createGain();
    overGain.gain.value = 0.22;

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + dur / 1000 + 0.5);
    overtone.stop(now + dur / 1000 + 0.5);
  },
  schedule() {
    if (!this.playing) return;
    const [freq, dur] = this.notes[this.step % this.notes.length];
    this.playTone(freq, dur);
    this.step++;
    this.timer = setTimeout(() => this.schedule(), dur);
  },
  toggle(forcePlay) {
    const btn = document.getElementById("music-btn");
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    const shouldPlay = typeof forcePlay === "boolean" ? forcePlay : !this.playing;
    if (shouldPlay && !this.playing) {
      this.playing = true;
      btn.classList.add("active");
      this.schedule();
    } else if (!shouldPlay && this.playing) {
      this.playing = false;
      btn.classList.remove("active");
      clearTimeout(this.timer);
    }
  }
};
