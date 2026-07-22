const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  playerScore: document.getElementById("playerScore"),
  cpuScore: document.getElementById("cpuScore"),
  panel: document.getElementById("messagePanel"),
  eyebrow: document.getElementById("messageEyebrow"),
  title: document.getElementById("messageTitle"),
  body: document.getElementById("messageBody"),
  start: document.getElementById("startButton"),
  callout: document.getElementById("pointCallout"),
  sound: document.getElementById("soundButton"),
  soundIcon: document.getElementById("soundIcon")
};

const W = canvas.width;
const H = canvas.height;
const TABLE = { farY: 140, nearY: 625, farHalf: 225, nearHalf: 480, centerX: W / 2 };
const keys = new Set();
const particles = [];

let state = "menu";
let lastTime = 0;
let muted = false;
let audioContext = null;
let serveTimer = 0;
let pointerActive = false;

const game = {
  playerScore: 0,
  cpuScore: 0,
  playerX: 0,
  cpuX: 0,
  playerVelocity: 0,
  cpuVelocity: 0,
  playerRallyHits: 0,
  cpuWillMiss: false,
  cpuMissDirection: 1,
  winner: null
};

const ball = {
  x: 0, y: 0, z: .18,
  vx: 0, vy: 0, vz: 0,
  trail: [],
  lastHit: "cpu"
};

function project(x, y, z = 0) {
  const depth = (y + 1) / 2;
  // Keep perspective math valid after the ball crosses either end of the
  // table. Math.pow(negative, fractional) returns NaN and used to crash the
  // canvas just before a far-end point was awarded.
  const curve = Math.sign(depth) * Math.pow(Math.abs(depth), 1.16);
  const halfWidth = TABLE.farHalf + (TABLE.nearHalf - TABLE.farHalf) * curve;
  const screenY = TABLE.farY + (TABLE.nearY - TABLE.farY) * curve;
  const scale = Math.max(.25, .48 + curve * .72);
  return { x: TABLE.centerX + x * halfWidth, y: screenY - z * 235 * scale, groundY: screenY, scale };
}

function tone(frequency, duration = .06, type = "sine", volume = .035) {
  if (muted) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (_) { /* Audio is optional. */ }
}

function resetBall(server = Math.random() < .5 ? "player" : "cpu") {
  ball.x = 0;
  ball.y = server === "player" ? .73 : -.73;
  ball.z = .22;
  ball.vx = (Math.random() - .5) * .42;
  ball.vy = server === "player" ? -1.25 : 1.25;
  ball.vz = 1.75;
  ball.lastHit = server;
  ball.trail.length = 0;
  game.playerRallyHits = 0;
  game.cpuWillMiss = false;
  serveTimer = .72;
}

function startMatch() {
  if (state === "paused") {
    state = "playing";
  } else {
    game.playerScore = 0;
    game.cpuScore = 0;
    game.playerX = 0;
    game.cpuX = 0;
    game.winner = null;
    updateScore();
    resetBall("player");
    state = "playing";
  }
  ui.panel.classList.add("hidden");
  tone(520, .09, "triangle", .04);
}

function showPanel(eyebrow, title, body, button) {
  ui.eyebrow.textContent = eyebrow;
  ui.title.textContent = title;
  ui.body.innerHTML = body;
  ui.start.innerHTML = `${button} <span>→</span>`;
  ui.panel.classList.remove("hidden");
}

function pauseGame() {
  if (state === "playing") {
    state = "paused";
    showPanel("MATCH PAUSED", "TIME OUT", "Take a breath. The table will wait.", "RESUME");
  } else if (state === "paused") {
    state = "playing";
    ui.panel.classList.add("hidden");
  }
}

function updateScore() {
  ui.playerScore.textContent = game.playerScore;
  ui.cpuScore.textContent = game.cpuScore;
}

function hasWonMatch(score, opponentScore) {
  return score >= 11 && score - opponentScore >= 2;
}

function getScoreCallout(side) {
  const tiedAtDeuce = game.playerScore >= 10 && game.playerScore === game.cpuScore;
  if (tiedAtDeuce) return { text: "DEUCE", color: "#f2f7f2" };

  const inDeuceGame = game.playerScore >= 10 && game.cpuScore >= 10;
  if (inDeuceGame && Math.abs(game.playerScore - game.cpuScore) === 1) {
    return {
      text: side === "player" ? "ADVANTAGE YOU" : "ADVANTAGE CPU",
      color: side === "player" ? "#d8ff3e" : "#ff6138"
    };
  }

  return {
    text: side === "player" ? "NICE SHOT" : "CPU SCORES",
    color: side === "player" ? "#d8ff3e" : "#ff6138"
  };
}

function callout(text, color) {
  ui.callout.textContent = text;
  ui.callout.style.color = color;
  ui.callout.classList.remove("show");
  void ui.callout.offsetWidth;
  ui.callout.classList.add("show");
}

function awardPoint(side) {
  if (state !== "playing") return false;
  side === "player" ? game.playerScore++ : game.cpuScore++;
  updateScore();
  const scoreCallout = getScoreCallout(side);
  callout(scoreCallout.text, scoreCallout.color);
  tone(side === "player" ? 720 : 180, .16, side === "player" ? "triangle" : "sawtooth", .045);

  if (hasWonMatch(game.playerScore, game.cpuScore) || hasWonMatch(game.cpuScore, game.playerScore)) {
    state = "gameover";
    game.winner = game.playerScore > game.cpuScore ? "player" : "cpu";
    setTimeout(() => showPanel(
      game.winner === "player" ? "MATCH COMPLETE" : "MATCH OVER",
      game.winner === "player" ? "YOU WIN!" : "CPU WINS",
      `Final score ${game.playerScore} – ${game.cpuScore}.<br>${game.winner === "player" ? "That table is yours." : "Ready for a rematch?"}`,
      "PLAY AGAIN"
    ), 700);
    return true;
  }
  resetBall(side === "player" ? "cpu" : "player");
  return true;
}

function createImpact(x, y, color) {
  const p = project(x, y, .12);
  for (let i = 0; i < 9; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 25 + Math.random() * 65;
    particles.push({ x: p.x, y: p.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color });
  }
}

function update(dt) {
  const move = (keys.has("a") || keys.has("arrowleft") ? -1 : 0) + (keys.has("d") || keys.has("arrowright") ? 1 : 0);
  if (!pointerActive) game.playerVelocity += move * 5.8 * dt;
  game.playerVelocity *= Math.pow(.0008, dt);
  game.playerX += game.playerVelocity * dt;
  game.playerX = Math.max(-.78, Math.min(.78, game.playerX));

  let target = ball.vy < 0 ? ball.x + ball.vx * Math.max(0, (ball.y + .88) / Math.max(.1, -ball.vy)) * .72 : 0;
  // Longer rallies make the CPU increasingly likely to misread a shot. It moves
  // the wrong way as the ball approaches so wins still look earned and natural.
  if (ball.vy < 0 && game.cpuWillMiss) {
    const approach = Math.max(0, Math.min(1, (-ball.y - .05) / .82));
    target += game.cpuMissDirection * (.18 + approach * .58);
  }
  const cpuError = Math.sin(performance.now() * .0017) * .055;
  const cpuDelta = Math.max(-1, Math.min(1, (target + cpuError - game.cpuX) * 3.35));
  game.cpuVelocity = cpuDelta * .84;
  game.cpuX = Math.max(-.78, Math.min(.78, game.cpuX + game.cpuVelocity * dt));

  particles.forEach(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 45 * dt;
    p.life -= 2.1 * dt;
  });
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);

  if (serveTimer > 0) {
    serveTimer -= dt;
    return;
  }

  ball.trail.unshift({ x: ball.x, y: ball.y, z: ball.z, life: 1 });
  if (ball.trail.length > 9) ball.trail.pop();
  ball.trail.forEach((point, i) => point.life = 1 - i / ball.trail.length);

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= 4.2 * dt;

  // The ball only bounces while it is actually above the tabletop. Once it
  // crosses a side edge, gravity carries it down into the arena.
  if (ball.z <= .025 && ball.vz < 0 && Math.abs(ball.y) < .96 && Math.abs(ball.x) < .97) {
    ball.z = .025;
    ball.vz = Math.abs(ball.vz) * .79;
    tone(220, .035, "sine", .025);
    createImpact(ball.x, ball.y, "#d8ff3e");
  }

  const atPlayer = ball.vy > 0 && ball.y >= .83 && ball.y <= 1.02;
  if (atPlayer && Math.abs(ball.x - game.playerX) < .29 && ball.z < .48) {
    const offset = (ball.x - game.playerX) / .29;
    ball.y = .82;
    ball.vy = -(1.34 + Math.min(game.playerScore, 5) * .025);
    // Edge hits and rushed paddle movement add much more sideways spin, so a
    // poorly timed return can genuinely leave the table.
    ball.vx = offset * 1.22 + game.playerVelocity * .24;
    ball.vz = 1.45 + Math.abs(offset) * .35;
    ball.lastHit = "player";
    game.playerRallyHits++;

    // Give the player a fair opening, then ramp the miss chance with every
    // return: 14%, 27%, 40%, 53%, up to a 66% cap.
    const missChance = Math.min(.66, Math.max(0, (game.playerRallyHits - 1) * .13 + .01));
    game.cpuWillMiss = Math.random() < missChance;
    game.cpuMissDirection = ball.x >= game.cpuX ? -1 : 1;
    createImpact(ball.x, .86, "#d8ff3e");
    tone(420 + Math.abs(offset) * 120, .055, "square", .03);
  }

  const atCpu = ball.vy < 0 && ball.y <= -.83 && ball.y >= -1.02;
  if (atCpu && !game.cpuWillMiss && Math.abs(ball.x - game.cpuX) < .27 && ball.z < .45) {
    const offset = (ball.x - game.cpuX) / .27;
    ball.y = -.82;
    ball.vy = 1.28 + Math.min(game.cpuScore, 5) * .03;
    ball.vx = offset * 1.02 + game.cpuVelocity * .18 + (Math.random() - .5) * .18;
    ball.vz = 1.42;
    ball.lastHit = "cpu";
    game.cpuWillMiss = false;
    createImpact(ball.x, -.86, "#ff6138");
    tone(330, .05, "square", .028);
  }

  // Resolve at most one scoring condition per frame. Scoring resets the ball,
  // so continuing to test that new ball against the old play can corrupt the
  // next serve and make the match appear to freeze.
  let pointWinner = null;
  if (ball.y > 1.14) {
    pointWinner = ball.lastHit === "cpu" ? "cpu" : "player";
  } else if (ball.y < -1.14) {
    pointWinner = ball.lastHit === "player" ? "player" : "cpu";
  } else {
    // Let an out ball travel visibly past the edge before calling the point.
    const wentWide = Math.abs(ball.x) > 1.3;
    const fellBesideTable = Math.abs(ball.x) > .97 && ball.z < -.2;
    if (wentWide || fellBesideTable) {
      pointWinner = ball.lastHit === "player" ? "cpu" : "player";
    }
  }

  if (pointWinner) {
    awardPoint(pointWinner);
    return;
  }
}

function polygon(points, fill, stroke, width = 1) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function drawArena() {
  ctx.clearRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 330, 20, W / 2, 360, 530);
  glow.addColorStop(0, "rgba(49,96,68,.25)");
  glow.addColorStop(1, "rgba(3,8,5,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = "rgba(111,139,122,.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 11; i++) {
    const y = 505 + i * 19;
    ctx.beginPath(); ctx.moveTo(70 - i * 12, y); ctx.lineTo(W - 70 + i * 12, y); ctx.stroke();
  }
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath(); ctx.moveTo(W / 2, 435); ctx.lineTo(W / 2 + i * 100, H); ctx.stroke();
  }

  const farL = project(-1, -1), farR = project(1, -1), nearR = project(1, 1), nearL = project(-1, 1);
  polygon([
    { x: nearL.x, y: nearL.y }, { x: nearR.x, y: nearR.y },
    { x: nearR.x - 8, y: nearR.y + 24 }, { x: nearL.x + 8, y: nearL.y + 24 }
  ], "#07100c");

  const tableGradient = ctx.createLinearGradient(0, farL.y, 0, nearL.y);
  tableGradient.addColorStop(0, "#173e31");
  tableGradient.addColorStop(.55, "#14523d");
  tableGradient.addColorStop(1, "#0f6747");
  polygon([farL, farR, nearR, nearL], tableGradient, "#c9f642", 3);

  ctx.save();
  ctx.globalAlpha = .12;
  for (let i = 1; i < 8; i++) {
    const y = -1 + i * .25;
    const a = project(-1, y), b = project(1, y);
    ctx.strokeStyle = "#c9f4d8"; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();

  const centerFar = project(0, -1), centerNear = project(0, 1);
  ctx.strokeStyle = "rgba(220,255,232,.6)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(centerFar.x, centerFar.y); ctx.lineTo(centerNear.x, centerNear.y); ctx.stroke();

  const netL = project(-1.03, 0), netR = project(1.03, 0);
  const netHeight = 48;
  ctx.fillStyle = "rgba(4,10,7,.82)";
  ctx.fillRect(netL.x, netL.y - netHeight, netR.x - netL.x, netHeight);
  ctx.strokeStyle = "rgba(202,235,216,.28)"; ctx.lineWidth = 1;
  for (let x = netL.x; x <= netR.x; x += 13) { ctx.beginPath(); ctx.moveTo(x, netL.y - netHeight); ctx.lineTo(x, netL.y); ctx.stroke(); }
  for (let y = netL.y - netHeight; y <= netL.y; y += 10) { ctx.beginPath(); ctx.moveTo(netL.x, y); ctx.lineTo(netR.x, y); ctx.stroke(); }
  ctx.strokeStyle = "#e9f1eb"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(netL.x - 3, netL.y - netHeight); ctx.lineTo(netR.x + 3, netR.y - netHeight); ctx.stroke();
  ctx.fillStyle = "#d8ff3e";
  ctx.fillRect(netL.x - 5, netL.y - netHeight - 4, 7, netHeight + 10);
  ctx.fillRect(netR.x - 2, netR.y - netHeight - 4, 7, netHeight + 10);
}

function drawPaddle(x, y, color, isNear) {
  const p = project(x, y, .13);
  const scale = isNear ? 1.05 : .62;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(isNear ? -.05 : .04);
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 15;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "#101713";
  ctx.fillRect(-8 * scale, 5 * scale, 16 * scale, 42 * scale);
  ctx.beginPath();
  ctx.ellipse(0, 0, 70 * scale, 20 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = "rgba(255,255,255,.72)";
  ctx.lineWidth = 2 * scale;
  ctx.stroke();
  ctx.restore();
}

function drawBall() {
  ball.trail.slice().reverse().forEach((point, index) => {
    const p = project(point.x, point.y, point.z);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, 7 * p.scale * point.life), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(216,255,62,${.035 + index * .012})`;
    ctx.fill();
  });

  const p = project(ball.x, ball.y, ball.z);
  const ground = project(ball.x, ball.y, 0);
  const shadowSize = 12 * p.scale * Math.max(.45, 1 - ball.z * .45);
  ctx.save();
  ctx.filter = "blur(5px)";
  ctx.beginPath(); ctx.ellipse(ground.x, ground.y, shadowSize * 1.5, shadowSize * .5, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0,0,0,${Math.max(.12, .44 - ball.z * .25)})`; ctx.fill();
  ctx.restore();

  const radius = 10.5 * p.scale;
  const gradient = ctx.createRadialGradient(p.x - radius * .35, p.y - radius * .4, 1, p.x, p.y, radius);
  gradient.addColorStop(0, "#ffffff"); gradient.addColorStop(.25, "#f4ffbe"); gradient.addColorStop(1, "#b5e71e");
  ctx.shadowColor = "#d8ff3e"; ctx.shadowBlur = 15;
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fillStyle = gradient; ctx.fill();
  ctx.shadowBlur = 0;
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 3, 3);
  });
  ctx.globalAlpha = 1;
}

function draw() {
  drawArena();
  drawPaddle(game.cpuX, -.88, "#ff6138", false);
  drawBall();
  drawParticles();
  drawPaddle(game.playerX, .91, "#d8ff3e", true);
}

function loop(time) {
  const dt = Math.min(.025, (time - lastTime) / 1000 || 0);
  lastTime = time;
  if (state === "playing") update(dt);
  draw();
  requestAnimationFrame(loop);
}

function moveFromPointer(event) {
  const rect = canvas.getBoundingClientRect();
  const canvasX = (event.clientX - rect.left) * (W / rect.width);
  const normalized = (canvasX - TABLE.centerX) / TABLE.nearHalf;
  const next = Math.max(-.78, Math.min(.78, normalized));
  game.playerVelocity = (next - game.playerX) * 8;
  game.playerX = next;
}

document.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["a", "d", "arrowleft", "arrowright", "p", " "].includes(key)) event.preventDefault();
  keys.add(key);
  if (key === "p") pauseGame();
  if ((key === " " || key === "enter") && state !== "playing") startMatch();
});
document.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
canvas.addEventListener("pointerdown", event => { pointerActive = true; canvas.setPointerCapture(event.pointerId); moveFromPointer(event); });
canvas.addEventListener("pointermove", event => { if (pointerActive || event.pointerType === "mouse") moveFromPointer(event); });
canvas.addEventListener("pointerup", () => { pointerActive = false; });
canvas.addEventListener("pointercancel", () => { pointerActive = false; });
window.addEventListener("blur", () => { keys.clear(); if (state === "playing") pauseGame(); });
ui.start.addEventListener("click", startMatch);
ui.sound.addEventListener("click", () => {
  muted = !muted;
  ui.soundIcon.textContent = muted ? "×" : "♪";
  ui.sound.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
  if (!muted) tone(600, .06, "triangle", .03);
});

resetBall("player");
requestAnimationFrame(loop);
