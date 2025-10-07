//game.js

/* ---------- Configurable ---------- */
const gameConfig = {
    matchSeconds: 180,
    playerSpeed: 150,
    sprintMultiplier: 1.4,
    aiSpeed: 150,
    staminaMax: 100,
    staminaDrainPerSec: 28,
    staminaRecoverPerSec: 18,
    ballFriction: 0.985,
    passPower: 340,
    shootPower: 640,
    playerRadius: 12,
    ballRadius: 8,
    goalWidth: 140,
//    cameraLerp: 0.12,
    replayBufferSeconds: 8,
    spectatorRows: 6,
    spectatorCols: 80
};


/* ---------- Play Mode ---------- */

let playMode = "HUMANvAI";


/* ---------- Canvas & World ---------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const pitch = { x: 40, y: 40, w: W - 80, h: H - 80 };
const worldCenter = { x: pitch.x + pitch.w / 2, y: pitch.y + pitch.h / 2 };


/* ---------- Utility Library ---------- */
const Vec = {
    len(v){ return Math.hypot(v.x, v.y); },
    norm(v){ const l = this.len(v) || 1; return { x: v.x / l, y: v.y / l }; },
    dist(a,b){ return Math.hypot(a.x - b.x, a.y - b.y); },
    clamp(v,a,b){ return Math.max(a, Math.min(v, b)); },
    moveToward(obj, target, spd, dt){
        const dir = this.norm({ x: target.x - obj.x, y: target.y - obj.y });
        obj.x += dir.x * spd * dt;
        obj.y += dir.y * spd * dt;
    }
};


CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
};


/* ---------- Globals / State ---------- */
let lastTime = 0;
let running = true;
let autoPlay = false;

/* HUD elements assumed present in HTML */
const scoreEl = document.getElementById('score');
const timeEl = document.getElementById('time');
const playerInfoEl = document.getElementById('playerInfo');

const replayBtnEl = document.getElementById('replayBtn');
const restartBtnEl = document.getElementById('restart');
const aiToggleEl = document.getElementById('aiToggle');
const startBtnEl = document.getElementById('startBtn');



/* Input */
const keys = {};
let gpState = { connected:false, axes:[0,0], buttons:[] };

/* Touch joystick */
let touchEnabled = false;
let touchInput = { x:0, y:0, active:false };

/* Linesmen (two touchline referees) <<< NEW */
const linesmen = {
    top: { x: worldCenter.x, y: pitch.y - 14, flagUp: false },
    bottom: { x: worldCenter.x, y: pitch.y + pitch.h + 14, flagUp: false }
};


/* Game state */
const state = {
    timeLeft: gameConfig.matchSeconds,
    score: { left: 0, right: 0 },
    players: [],
    ball: null,
    possessionId: null,
    setPiece: null,
    spectatorsSeed: Math.random() * 9999
};


/* Replay buffer */
const replay = {
    buffer: [],
    maxFrames: Math.ceil(60 * gameConfig.replayBufferSeconds),
    playing: false
};

/* Audio */
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function beep(freq=600, t=0.06){
    try{
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.value = 0.0001;
        o.connect(g); g.connect(audioCtx.destination);
        const now = audioCtx.currentTime;
        g.gain.linearRampToValueAtTime(0.12, now+0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t);
        o.start(now); o.stop(now + t + 0.02);
    } catch(e){}
}
function announce(text){
    if('speechSynthesis' in window){
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.02;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
    }
}


/* ---------- Entities ---------- */

function makePlayer(id, x, y, team, role='outfield', isHuman=false, squad=0){
    return {
        id, x, y, vx:0, vy:0, team, role, isHuman,
        hasBall: false,
        stamina: gameConfig.staminaMax,
        facing: 0,
        color: team === 'left' ? '#2f6bfd' : '#ff5c6c',
        squad: squad,
        homePos: { x, y } // set initially, will keep formation slot
    };
}
function makeBall(x,y){
    return { x,y, vx:0, vy:0, spin:0, radius: gameConfig.ballRadius };
}

let goalJustScored = false;
let goalDelayTimer = 0;



//Add Play Mode Switch UI
const modeBtnEl = document.getElementById('modeBtn');
if(modeBtnEl){
    modeBtnEl.addEventListener('click', () => {
        if(playMode === "HUMANvAI") playMode = "AIvAI";
        else if(playMode === "AIvAI") playMode = "HUMANvHUMAN";
        else playMode = "HUMANvAI";
        announce("Play mode: " + playMode);
        modeBtnEl.textContent = "Mode: " + playMode;
        setupTeamsByMode();
    });
}


function setupTeamsByMode() {
    for (const p of state.players) {
        if (playMode === "AIvAI") p.isHuman = false;
        else if (playMode === "HUMANvAI") p.isHuman = (p.team === 'left' && p.squad === 1);
        else if (playMode === "HUMANvHUMAN") p.isHuman = (p.squad === 1);
    }
}


/* ---------- Init: deterministic 11v11 formation ---------- */
function setup(){
    state.players = [];
    const leftGoalX = pitch.x + 20;
    const rightGoalX = pitch.x + pitch.w - 20;
    const leftPositions = [
        {x: pitch.x + 20, y: worldCenter.y}, // GK - squad 1 -> p1
        {x: pitch.x + 120, y: worldCenter.y - 200}, // 2 (left back)
        {x: pitch.x + 180, y: worldCenter.y - 60},  // 3 (left center back)
        {x: pitch.x + 180, y: worldCenter.y + 60},  // 4 (right center back)
        {x: pitch.x + 120, y: worldCenter.y + 200}, // 5 (right back)
        {x: pitch.x + 300, y: worldCenter.y - 120}, // 6 (left midfielder)
        {x: pitch.x + 300, y: worldCenter.y + 120}, // 7 (right midfielder)
        {x: pitch.x + 420, y: worldCenter.y - 160}, // 8 (left forward wide)
        {x: pitch.x + 420, y: worldCenter.y + 160}, // 9 (right forward wide)
        {x: pitch.x + 520, y: worldCenter.y - 40},  // 10 (support striker)
        {x: pitch.x + 540, y: worldCenter.y + 40}   // 11 (main striker)

    ];
    for(let i=0;i<11;i++){
        const num = i+1;
        const pos = leftPositions[i];
        const id = 'p' + num;
        const role = (num === 1) ? 'GK' : 'outfield';
        const human = (num === 1) ? true : false; // default: left GK human (you can reassign)
        const p = makePlayer(id, pos.x, pos.y, 'left', role, human, num);
        p.homePos = { x: pos.x, y: pos.y };
        state.players.push(p);
    }

    // Right team: squad numbers 1..11 mapped to ids p12..p22 (so right squad n -> id p(11+n))
    const rightPositions = leftPositions.map(pt => ({ x: pitch.x + pitch.w - (pt.x - pitch.x), y: pt.y }));
    for(let i=0;i<11;i++){
        const num = i+1;
        const id = 'p' + (11 + num); // 12..22
        const pos = rightPositions[i];
        const role = (num === 1) ? 'GK' : 'outfield';
        const p = makePlayer(id, pos.x, pos.y, 'right', role, false, num);
        p.homePos = { x: pos.x, y: pos.y };
        state.players.push(p);
    }

    state.ball = makeBall(worldCenter.x, worldCenter.y);

    // ✅ Leave ball at center until kickoff
    state.possessionId = null;
    state.players.forEach(p => p.hasBall = false);
    state.ball.x = worldCenter.x;
    state.ball.y = worldCenter.y;

    state.timeLeft = gameConfig.matchSeconds;
    state.score.left = 0; state.score.right = 0;
    replay.buffer = []; replay.playing = false;

    running = false; // <-- DO NOT start automatically
    autoPlay = false;
    aiToggleEl && (aiToggleEl.textContent = 'Auto Play: OFF');

    // ✅ Ensure no player starts on the opponent’s half
    for (const p of state.players) {
        if (p.team === 'left' && p.x > worldCenter.x - 10) {
            p.x = worldCenter.x - 50; // push slightly back to own half
            p.homePos.x = p.x;
        }
        if (p.team === 'right' && p.x < worldCenter.x + 10) {
            p.x = worldCenter.x + 50;
            p.homePos.x = p.x;
        }
    }

    // ✅ Alternate who starts each new match (default: left starts first)
    state.kickoffTeam = state.kickoffTeam 
        ? (state.kickoffTeam === 'left' ? 'right' : 'left') 
        : 'left';
    const kickoffTeam = state.kickoffTeam;

    // ✅ Place one striker (No. 10 or 11) of that team at center with the ball
    const striker = state.players.find(p => p.team === kickoffTeam && (p.squad === 10 || p.squad === 11));
    if (striker) {
        striker.x = worldCenter.x + (kickoffTeam === 'left' ? -10 : 10);
        striker.y = worldCenter.y;
        striker.homePos = { x: striker.x, y: striker.y };
        striker.hasBall = true;
        state.possessionId = striker.id;
    }
    // ✅ Ball always on center
    state.ball.x = worldCenter.x;
    state.ball.y = worldCenter.y;

    announce(`Kick off ready! ${kickoffTeam.toUpperCase()} team starts`);
    refereeWhistle();
    updateScore();
    setupTeamsByMode();
    // linesmen positions
    linesmen.top.y = pitch.y + 10;
    linesmen.bottom.y = pitch.y + pitch.h - 10;
    linesmen.top.x = pitch.x + pitch.w/2;
    linesmen.bottom.x = pitch.x + pitch.w/2;
}



//2️⃣ Add a referee entity
const referee = {
    x: worldCenter.x,
    y: worldCenter.y - 40,
    vx: 0, vy: 0,
    whistleCooldown: 0
};


function updateReferee(dt){
    const margin = 20;
    // desired position follows the ball but keeps an offset when a player has possession
    let desired = {
        x: Vec.clamp(state.ball.x, pitch.x + margin, pitch.x + pitch.w - margin),
        y: Vec.clamp(state.ball.y, pitch.y + margin, pitch.y + pitch.h - margin)
    };

    if (state.possessionId) {
        const poss = state.players.find(p => p.id === state.possessionId);
        if (poss) {
            // position the referee slightly behind the play and offset a bit on the Y axis
            const behind = 90; // how far behind the play the ref stays
            const lateral = 30 * (Math.random() - 0.5); // small jitter so ref isn't robotic
            const towardOppGoal = (poss.team === 'left') ? 1 : -1;
            desired.x = Vec.clamp(poss.x - towardOppGoal * behind, pitch.x + margin, pitch.x + pitch.w - margin);
            desired.y = Vec.clamp(poss.y + lateral, pitch.y + margin, pitch.y + pitch.h - margin);
        }
    }

    // move toward desired
    const dir = { x: desired.x - referee.x, y: desired.y - referee.y };
    const dist = Math.hypot(dir.x, dir.y);
    const speed = 160;
    if (dist > 1) {
        const moveDist = Math.min(dist, speed * dt);
        referee.x += (dir.x / dist) * moveDist;
        referee.y += (dir.y / dist) * moveDist;
    }

    // ensure referee doesn't crowd the ball (push back)
    const minDistFromBall = 60;
    const db = Vec.dist(referee, state.ball);
    if (db < minDistFromBall && db > 0.0001) {
        const push = Vec.norm({ x: referee.x - state.ball.x, y: referee.y - state.ball.y });
        const pushAmount = (minDistFromBall - db);
        referee.x += push.x * pushAmount;
        referee.y += push.y * pushAmount;
    }

    // clamp inside pitch bounds
    referee.x = Vec.clamp(referee.x, pitch.x + margin, pitch.x + pitch.w - margin);
    referee.y = Vec.clamp(referee.y, pitch.y + margin, pitch.y + pitch.h - margin);

    if (referee.whistleCooldown > 0) referee.whistleCooldown -= dt;
}

drawLinesmanHuman(linesmen.top.x, linesmen.top.y, 0, linesmen.top.flagUp);
drawLinesmanHuman(linesmen.bottom.x, linesmen.bottom.y, 0, linesmen.bottom.flagUp);

// Players (already fine if using drawHuman)
for (const p of state.players) {
    const color = p.team === 'left' ? '#2f6bfd' : '#ff5c6c';
    drawHuman(p.x, p.y, p.facing || 0, color, p.role === 'GK');
}


//4️⃣ Trigger whistle
function refereeWhistle() {
    try {
        const now = audioCtx.currentTime;
        const freqs = [1200, 1600, 1300];
        freqs.forEach((f, i) => {
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            o.type = 'square';
            o.frequency.value = f;
            g.gain.value = 0.0001;
            o.connect(g); g.connect(audioCtx.destination);
            g.gain.linearRampToValueAtTime(0.2, now + i * 0.1);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3 + i * 0.1);
            o.start(now + i * 0.05);
            o.stop(now + 0.4 + i * 0.1);
        });
    } catch(e){}
}

function whistleLong() {
    try {
        const now = audioCtx.currentTime;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'square';
        o.frequency.value = 1250;
        g.gain.value = 0.0001;
        o.connect(g); g.connect(audioCtx.destination);
        g.gain.linearRampToValueAtTime(0.3, now + 0.1);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
        o.start(now);
        o.stop(now + 1.4);
    } catch(e){}
}

function whistleShort() {
    try {
        const now = audioCtx.currentTime;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'square';
        o.frequency.value = 1500;
        g.gain.value = 0.0001;
        o.connect(g); g.connect(audioCtx.destination);
        g.gain.linearRampToValueAtTime(0.25, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
        o.start(now);
        o.stop(now + 0.35);
    } catch(e){}
}






/* ---------- HUD helpers ---------- */
function updateScore(){ if(scoreEl) scoreEl.textContent = `${state.score.left} — ${state.score.right}`; }
function formatTime(sec){ const s = Math.ceil(sec); const mm = Math.floor(s/60).toString().padStart(2,'0'); const ss = (s%60).toString().padStart(2,'0'); return `${mm}:${ss}`; }

/* ---------- Gamepad poll (unchanged) ---------- */
function pollGamepad(){
    const g = navigator.getGamepads && navigator.getGamepads()[0];
    if(g){
        gpState.connected = true;
        gpState.axes[0] = g.axes[0]; gpState.axes[1] = g.axes[1];
        gpState.buttons[0] = g.buttons[0].pressed; gpState.buttons[1] = g.buttons[1].pressed;
        const human = state.players.find(pp => pp.isHuman);
        if(human && g.buttons[0].pressed) { attemptPass(human); }
        if(human && g.buttons[1].pressed) { attemptShoot(human); }
    } else {
        gpState.connected = false;
    }
}

/* ---------- Loop & start ---------- */
function loop(ts){
    if(!lastTime) lastTime = ts;
    const dt = Math.min(0.05, (ts - lastTime) / 1000);
    lastTime = ts;

    if(running) update(dt);
    render();

    if(running) requestAnimationFrame(loop);
}

/* ---------- Selection helpers (use id directly) ---------- */
function selectHumanById(id){
    // disable AutoPlay if engaged
    if(autoPlay){
        autoPlay = false;
        aiToggleEl && (aiToggleEl.textContent = 'Auto Play: OFF');
    }
    // clear any human flags
    for(const pl of state.players) pl.isHuman = false;
    const found = state.players.find(pp => pp.id === id);
    if(found){
        found.isHuman = true;
        playerInfoEl && (playerInfoEl.textContent = `Controlling ${found.team} #${found.squad} (${found.id})`);
        announce(`You control ${found.team} number ${found.squad}`);
        // if the player is a GK, ensure they stay in box (constrain immediately)
        if(found.role === 'GK') constrainGoalkeeperToBox(found);
    } else {
        playerInfoEl && (playerInfoEl.textContent = `Player ${id} not found`);
    }
}

/* ---------- Possession helpers ---------- */
function assignNearestToBall(setBallPos = true){
    let best = null, bestD = 1e9;
    for(const p of state.players){
        const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
        if(d < bestD){ bestD = d; best = p; }
    }
    if(best){
        setPossession(best);
        if(setBallPos){
            state.ball.x = best.x;
            state.ball.y = best.y;
            state.ball.vx = state.ball.vy = 0;
        }
    }
}


/* ---------- Input Handling ---------- */
window.addEventListener('keydown', e => {
    // resume audio on interaction
    if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    const raw = e.key;
    // helper to parse top-row and numpad keys consistently
    let mapNum = null;
    if(/^Numpad[0-9]$/.test(raw)){
        mapNum = parseInt(raw.replace('Numpad',''),10);
    } else if(/^[1-9]$/.test(raw)){
        mapNum = parseInt(raw,10);
    } else if(raw === '0') {
        mapNum = 10;
    } else if(raw === '-') {
        mapNum = 11;
    }
    if(mapNum !== null && mapNum >=1 && mapNum <= 11){

        if(e.shiftKey){
            const targetId = 'p' + (11 + mapNum); // right team id
            selectHumanById(targetId);
        } else {
            const targetId = 'p' + mapNum; // left team id
            selectHumanById(targetId);
        }
        e.preventDefault();
        return;
    }

    const num = parseInt(e.key.replace('Numpad',''), 10);
    if (!isNaN(num) && num >= 1 && num <= 11) {
        const targetId = 'p' + (e.shiftKey ? 11 + num : num);
        selectHumanById(targetId);
        e.preventDefault();
    }

    // manual tackle key
    if(e.key.toLowerCase() === 't'){
        const human = state.players.find(p => p.isHuman);
        if(human){
            // find nearest opponent with ball
            const target = state.players
                .filter(p => p.team !== human.team && p.hasBall)
                .reduce((a,b)=> !a || Vec.dist(a,human) < Vec.dist(b,human)? a:b, null);
            if(target){
                // move toward opponent
                const dir = Vec.norm({ x: target.x - human.x, y: target.y - human.y });
                human.vx = dir.x * gameConfig.playerSpeed * 1.2;
                human.vy = dir.y * gameConfig.playerSpeed * 1.2;
                // tackle if close
                if(Vec.dist(human,target) < 20){
                    target.hasBall = false;
                    setPossession(human);
                    beep(1200,0.05);
                }
            }
        }
    }

    // General key tracking
    keys[e.key.toLowerCase()] = true;
    if(e.key === ' ') e.preventDefault(); // avoid scroll
});




function triggerOffside(player) {
    refereeWhistle();
    announce("Offside!");
    running = false;

    const restartTeam = (player.team === 'left') ? 'right' : 'left';
    const restartPos = {
        x: Vec.clamp(player.x, pitch.x + 80, pitch.x + pitch.w - 80),
        y: Vec.clamp(player.y, pitch.y + 60, pitch.y + pitch.h - 60)
    };

    // Move ball to restart point
    state.ball.x = restartPos.x;
    state.ball.y = restartPos.y;
    state.ball.vx = state.ball.vy = 0;

    // Clear possession
    for (const p of state.players) p.hasBall = false;
    state.possessionId = null;

    // Find nearest player of restart team
    const restarter = state.players
        .filter(p => p.team === restartTeam)
        .reduce((a,b)=> Vec.dist(a, state.ball) < Vec.dist(b, state.ball) ? a : b);

    setTimeout(() => {
        if (restarter) {
            setPossession(restarter);
            refereeWhistle();
            announce(`${restartTeam.toUpperCase()} free kick!`);
        }
        running = true;
    }, 1500);
}





//==================================================================================================================

function kickBall(from, dir, basePower, stamina = 1, spin = 0) {
    const power = basePower * (0.6 + 0.4 * stamina);
    const d = Vec.norm(dir);
    state.ball.vx = d.x * power;
    state.ball.vy = d.y * power;
    state.ball.spin = spin || (Math.random() - 0.5) * 0.6;
    from.hasBall = false;
    state.possessionId = null;
}


/* ---------- Update Loop ---------- */
/* ---------- Update Loop ---------- */
function update(dt) {
    if (!running) return;

    // Handle ongoing set-piece timer (kick/throw/corner waiting for human)
    if (state.setPiece) {
        state.setPiece.timer = (state.setPiece.timer || 0) + dt;

        // If taker is AI → execute immediately
        if (!state.setPiece.humanTaker) {
            executeSetPiece(state.setPiece);
            state.setPiece = null;
        } else {
            const timeout = state.setPiece.timeoutSeconds || 10;
            if (state.setPiece.timer > timeout) {
                executeSetPiece(Object.assign({}, state.setPiece, { forceAI: true }));
                state.setPiece = null;
            }
        }

        // While waiting, pause normal play
        running = !state.setPiece ? true : false;
    }

    // Assign AI control depending on mode
    for (const p of state.players) {
        const isAI =
            playMode === "AIvAI" ||
            (playMode === "HUMANvAI" && p.team === "right") ||
            (playMode === "HUMANvHUMAN" && !p.isHuman);

        if (isAI) {
            if (p.role === "GK") aiGoalkeeper(p, dt);
            else aiOutfield(p, dt);
        }
    }

    // Update match timer
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        running = false;
        state.ball.vx = state.ball.vy = 0;
        announce("Full time");
        beep(320, 0.12);
    }

    // Poll gamepad
    pollGamepad();

    // Move linesmen to follow ball horizontally
    const xClampLeft = pitch.x + 20;
    const xClampRight = pitch.x + pitch.w - 20;
    Object.values(linesmen).forEach(lm => {
        Vec.moveToward(
            lm,
            { x: Vec.clamp(state.ball.x, xClampLeft, xClampRight), y: lm.y },
            600,
            dt
        );
    });

    // Update all players
    for (const p of state.players) updatePlayer(p, dt);

    // --- Ball physics (dynamic friction tied to kick power) ---
    const b = state.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Spin slightly affects velocity
    b.vx += b.spin * 8 * dt;
    b.vy += -b.spin * 2 * dt;

    // Dynamic friction: stronger kick = less deceleration
    const kickPower = b.kickPower || 0;
    const powerNorm = Math.min(1, kickPower / (gameConfig.shootPower || 1));
    const baseF = gameConfig.ballFriction || 0.985;   // default friction
    const maxF = 0.997;                               // almost no friction for strong kicks
    const dynamicF = baseF + (maxF - baseF) * powerNorm;

    // Apply friction (frame-scaled)
    b.vx *= Math.pow(dynamicF, dt * 60);
    b.vy *= Math.pow(dynamicF, dt * 60);

    // Tiny stop threshold so ball becomes stationary
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 6) {
        b.vx = 0;
        b.vy = 0;
        b.spin = 0;
        b.kickPower = 0;
    }

    // Player-ball and player-player collisions
    for (const p of state.players) resolvePlayerBallCollision(p, b);
    for (let i = 0; i < state.players.length; i++) {
        for (let j = i + 1; j < state.players.length; j++) {
            resolvePlayerVsPlayer(state.players[i], state.players[j]);
        }
    }

    // Handle goal restart sequence
    if (goalJustScored) {
        goalDelayTimer += dt;

        if (goalDelayTimer < 2.5) {
            // Keep ball at center during celebration
            state.ball.x = worldCenter.x;
            state.ball.y = worldCenter.y;
            state.ball.vx = state.ball.vy = 0;
            running = false;
        } else {
            // After delay, kickoff
            setupKickoff(state.kickoffTeam);
            goalJustScored = false;
            running = true;
        }
    }

    // Boundary checks and game events
    constrainToPitch(state.ball);
    for (const p of state.players) constrainToPitch(p);

    handleBallOut();
    checkGoals();
    checkOffside();
    recordReplayFrame();
    updateReferee(dt);
}


function updateStamina(p, sprinting, dt){
    if(sprinting) p.stamina = Math.max(0, p.stamina - gameConfig.staminaDrainPerSec * dt);
    else p.stamina = Math.min(gameConfig.staminaMax, p.stamina + gameConfig.staminaRecoverPerSec * dt);
}


/* ---------- Player update (human + AI + GK) ---------- */
function updatePlayer(p, dt){
    p.vx *= 0.98; p.vy *= 0.98;
    let speed = p.isHuman ? gameConfig.playerSpeed : gameConfig.aiSpeed;

    const input = getPlayerInput(p);

    // sprint usage (humans only)
    const tryingSprint = input.sprint && p.stamina > 6;
    const sprintMul = tryingSprint ? gameConfig.sprintMultiplier : 1;
    const staminaFactor = 0.6 + 0.4 * (p.stamina / gameConfig.staminaMax);
    speed *= sprintMul * staminaFactor;

    if(p.isHuman){
        if(Math.abs(input.x) > 0.01 || Math.abs(input.y) > 0.01){
            const dir = Vec.norm({ x: input.x, y: input.y });
            p.vx += dir.x * speed * dt * 12;
            p.vy += dir.y * speed * dt * 12;
            p.facing = Math.atan2(dir.y, dir.x);
        }

        if(input.pass){ attemptPass(p); input.pass = false; }
        if(input.shoot){ attemptShoot(p); input.shoot = false; }

        if(p.role === 'GK') constrainGoalkeeperToBox(p);
    } else {

    }

    p.x += p.vx * dt; p.y += p.vy * dt;

    if (p.hasBall && state.possessionId === p.id) {
        const offset = 10;
        const dir = { x: Math.cos(p.facing || 0), y: Math.sin(p.facing || 0) };
        state.ball.x = p.x + dir.x * offset;
        state.ball.y = p.y + dir.y * offset;
        state.ball.vx = state.ball.vy = 0;

        if(!p.dribbleTimer) p.dribbleTimer = 0;
        p.dribbleTimer += dt;

        if(!p.isHuman){
            const nearestOpp = state.players.filter(pl=>pl.team!==p.team).reduce((a,b)=> Vec.dist(a,p) < Vec.dist(b,p) ? a : b);
            const pressured = nearestOpp ? Vec.dist(nearestOpp,p) < 90 : false;
            const dribbleLimit = pressured ? 0.8 : 1.4; 
            if(p.dribbleTimer > dribbleLimit){
                const passTarget = pickPassTarget(p) || pickSafeTeammate(p, 360);
                if(passTarget){ attemptPassTo(p, passTarget); p.dribbleTimer = 0; return; }
                if(pressured){
                    const dirClear = (p.team === 'left') ? { x: 1, y: (Math.random()*0.6-0.3) } : { x: -1, y: (Math.random()*0.6-0.3) };
                    const norm = Vec.norm(dirClear);
                    state.ball.vx = norm.x * (gameConfig.shootPower * 0.9);
                    state.ball.vy = norm.y * (gameConfig.shootPower * 0.8);
                    p.hasBall = false; state.possessionId = null;
                    p.dribbleTimer = 0;
                    return;
                }
            }
        }
    }
    // update HUD for first human
    if(p.isHuman && playerInfoEl){
        const speedNow = Math.round(Math.hypot(p.vx, p.vy));
        playerInfoEl.textContent = `Player ${p.squad} (${p.team}) | Stamina: ${Math.round(p.stamina)} | Speed: ${speedNow}`;
    }
    updateStamina(p, tryingSprint && (Math.abs(input.x) > 0.1 || Math.abs(input.y) > 0.1), dt);

}

function getPlayerInput(p){
    if(!p.isHuman) return { x:0, y:0, pass:false, shoot:false, sprint:false };
    // keyboard
    let mx = 0, my = 0;
    if(keys['w'] || keys['arrowup']) my -= 1;
    if(keys['s'] || keys['arrowdown']) my += 1;
    if(keys['a'] || keys['arrowleft']) mx -= 1;
    if(keys['d'] || keys['arrowright']) mx += 1;
    // touch
    if(touchEnabled && touchInput.active){ mx = touchInput.x; my = touchInput.y; }
    // gamepad
    if(gpState.connected){ mx = gpState.axes[0] || mx; my = gpState.axes[1] || my; }
    const pass = keys['e'] || (gpState.connected && gpState.buttons[0]);
    const shoot = keys[' '] || (gpState.connected && gpState.buttons[1]);
    const sprint = keys['shift'];
    return { x: mx, y: my, pass, shoot, sprint };
}


function setPossession(p){
    state.players.forEach(pl => pl.hasBall = false);
    p.hasBall = true;
    state.possessionId = p.id;

    p.dribbleTimer = 0;
    if(state.setPiece) {
        state.setPiece = null;
        running = true;
    }
    state.ball.vx *= 0.4;
    state.ball.vy *= 0.4;
}


function aiOutfield(p, dt){
    const ball = state.ball;
    const distToBall = Vec.dist(p, ball);

    const teammates = state.players.filter(pl => pl.team === p.team && pl.role !== 'GK' && pl.id !== p.id);
    const opponents = state.players.filter(pl => pl.team !== p.team);

    // nearest to ball on their team
    const nearestTeam = [...state.players.filter(pl=>pl.team===p.team)].sort((a,b)=>Vec.dist(a,ball)-Vec.dist(b,ball))[0];
    const teammateWithBall = state.players.find(pl => pl.team === p.team && pl.hasBall);
    const opponentWithBall = state.players.find(pl => pl.team !== p.team && pl.hasBall);

    if(opponentWithBall && (p === nearestTeam || Vec.dist(p, opponentWithBall) < 180)){
        const dir = Vec.norm({ x: opponentWithBall.x - p.x, y: opponentWithBall.y - p.y });
        p.vx = dir.x * gameConfig.aiSpeed;
        p.vy = dir.y * gameConfig.aiSpeed;
        if(Vec.dist(p, opponentWithBall) < 20){
            // attempt tackle steal with chance
            if(Math.random() < 0.6){
                opponentWithBall.hasBall = false;
                setPossession(p);
                beep(1100,0.05);
            }
        }
        return;
    }

    // If ball is free and we're near -> go for it
    if(!state.possessionId && Vec.dist(p, ball) < 120){
        const dir = Vec.norm({ x: ball.x - p.x, y: ball.y - p.y });
        p.vx = dir.x * gameConfig.aiSpeed;
        p.vy = dir.y * gameConfig.aiSpeed;
        return;
    }

    if(p.hasBall){
        // Basic dribble: move forward but consider support/pass
        const goalX = (p.team === 'left') ? pitch.x + pitch.w : pitch.x;
        const goalY = worldCenter.y;
        const forwardDir = Vec.norm({ x: goalX - p.x, y: goalY - p.y });

        // Slight zig-zag dribble (looks natural)
        const wiggle = Math.sin(Date.now() / 180) * 0.2;
        p.vx = (forwardDir.x + wiggle * 0.15) * gameConfig.aiSpeed * 0.9;
        p.vy = (forwardDir.y + wiggle * 0.15) * gameConfig.aiSpeed * 0.9;
        p.facing = Math.atan2(forwardDir.y, forwardDir.x);

        // choose best pass target if one is open and forward
        const passTarget = pickPassTarget(p);
        if(passTarget && Math.random() < 0.4){
            attemptPassTo(p, passTarget);
            return;
        }

        const nearestOpp = opponents.reduce((a,b)=> Vec.dist(a,p) < Vec.dist(b,p) ? a : b);
        const pressure = nearestOpp ? Vec.dist(nearestOpp, p) < 90 : false;
        if(pressure){
            // prefer safe pass/backwards or long clearance to flank
            if(Math.random() < 0.6){
                // pass to safest teammate
                const safe = pickSafeTeammate(p, 300);
                if(safe){ attemptPassTo(p, safe); return; }
            } else {
                // long clearance upfield
                const dir = (p.team === 'left') ? { x: 1, y: (Math.random()*0.6-0.3) } : { x: -1, y: (Math.random()*0.6-0.3) };
                const norm = Vec.norm(dir);
                state.ball.vx = norm.x * (gameConfig.shootPower * 0.9);
                state.ball.vy = norm.y * (gameConfig.shootPower * 0.8);
                p.hasBall = false; state.possessionId = null;
                return;
            }
        }

        const distToGoal = Math.abs(p.x - goalX);
        if(distToGoal < 180 && Math.random() < 0.18){
            attemptShoot(p);
            return;
        }

        return;
    }

    if(teammateWithBall){
        // compute teammates sorted by distance to ball
        const sameTeam = state.players.filter(pl => pl.team === p.team && pl.role !== 'GK' && pl.id !== p.id);
        const sortedByDist = sameTeam.sort((a,b)=> Vec.dist(a, teammateWithBall) - Vec.dist(b, teammateWithBall));
        const supportCount = 2; // you can tune to 2 or 3
        const isSupporter = sortedByDist.slice(0, supportCount).some(x => x.id === p.id);

        if(isSupporter){
            const offsetX = (p.team === 'left') ? -90 : 90;
            const side = ((p.squad % 3) - 1); // -1,0,1
            const offsetY = 60 * side + (Math.random()*30-15);
            const target = { x: teammateWithBall.x + offsetX, y: teammateWithBall.y + offsetY };
            const dir = Vec.norm({ x: target.x - p.x, y: target.y - p.y });
            p.vx = dir.x * gameConfig.aiSpeed * 0.9;
            p.vy = dir.y * gameConfig.aiSpeed * 0.9;

            // avoid offside - drop deeper if needed
            if(wouldBeOffside(p, target)){
                const deeper = { x: p.homePos.x + (p.team === 'left' ? -40 : 40), y: p.homePos.y };
                const ddir = Vec.norm({ x: deeper.x - p.x, y: deeper.y - p.y });
                p.vx = ddir.x * gameConfig.aiSpeed * 0.7;
                p.vy = ddir.y * gameConfig.aiSpeed * 0.7;
            }
        } else {
            // non-supporters hold shape / move back to home positions
            const dirHome = Vec.norm({ x: p.homePos.x - p.x, y: p.homePos.y - p.y });
            p.vx = dirHome.x * gameConfig.aiSpeed * 0.45;
            p.vy = dirHome.y * gameConfig.aiSpeed * 0.45;
        }
        return;
    }

    const homeDir = Vec.norm({ x: p.homePos.x - p.x, y: p.homePos.y - p.y });
    p.vx = homeDir.x * gameConfig.aiSpeed * 0.5;
    p.vy = homeDir.y * gameConfig.aiSpeed * 0.5;
}

/* ---------- Choose pass target heuristics ---------- */
function pickPassTarget(p){
    const mates = state.players.filter(pl => pl.team === p.team && pl.id !== p.id && pl.role !== 'GK');
    let best = null; let bestScore = -1e9;
    const opponents = state.players.filter(pl => pl.team !== p.team);

    for(const m of mates){
        const forward = (p.team === 'left') ? (m.x - p.x) : (p.x - m.x);
        const dist = Vec.dist(p, m);
        if(dist < 40) continue; // too close
        // openness = distance to nearest opponent
        const nearestOpp = Math.min(...opponents.map(o => Vec.dist(o, m)));
        let score = forward * 1.6 + nearestOpp * 0.9 - dist * 0.2 + (Math.random()*6);
        // penalize potential offside
        if(wouldBeOffside(m, m)) score -= 300;
        if(score > bestScore){ bestScore = score; best = m; }
    }
    // only return if reasonably positive score
    return bestScore > -50 ? best : null;
}

function wouldBeOffside(playerOrPos, pos){
    const poss = pos || { x: playerOrPos.x, y: playerOrPos.y };
    const defenders = state.players.filter(pl => pl.team !== playerOrPos.team && pl.role !== 'GK');
    if(defenders.length === 0) return false;
    const lastDefX = (playerOrPos.team === 'left') ? Math.min(...defenders.map(d=>d.x)) : Math.max(...defenders.map(d=>d.x));
    return (playerOrPos.team === 'left') ? (poss.x > lastDefX + 6) : (poss.x < lastDefX - 6);
}



/* ---------- Helper: pick safe teammate for GK/clearance ---------- */
function pickSafeTeammate(p, maxDist = 300) {
    const mates = state.players.filter(m => m.team === p.team && m.id !== p.id && m.role !== 'GK');
    const opponents = state.players.filter(o => o.team !== p.team);
    let safest = null, bestScore = -1e9;

    for (const m of mates) {
        const d = Vec.dist(p, m);
        if (d > maxDist) continue;
        const nearestOpp = Math.min(...opponents.map(o => Vec.dist(o, m)));
        const score = nearestOpp - d * 0.3 + (Math.random() * 5);
        if (score > bestScore) { safest = m; bestScore = score; }
    }
    return safest;
}




//1️⃣ Goalkeeper Distribution
function distributeGoalkeeper(gk) {
    if (!gk || !gk.hasBall) return;

    if (!gk.distributeTimer) gk.distributeTimer = 0;
    gk.distributeTimer += 1;
    if (gk.distributeTimer < 50) return; // small hold
    gk.distributeTimer = 0;

    const choice = Math.random();
    const staminaFactor = (gk.stamina || gameConfig.staminaMax) / gameConfig.staminaMax;

    if (choice < 0.3) {
        // throw / short lob
        const target = pickSafeTeammate(gk, 160);
        if (target) {
            const dir = { x: target.x - gk.x, y: target.y - gk.y };
            const base = gameConfig.passPower * 0.8;
            kickBall(gk, dir, base, staminaFactor, 0.2);
            announce("Goalkeeper throw");
        }
    } else if (choice < 0.6) {
        // short pass
        const target = pickSafeTeammate(gk, 260);
        if (target) {
            const dir = { x: target.x - gk.x, y: target.y - gk.y };
            const base = gameConfig.passPower * 1.05;
            kickBall(gk, dir, base, staminaFactor, 0.15);
            announce("Short pass");
        }
    } else {
        // long ball (forward)
        const targetY = worldCenter.y + (Math.random() * 200 - 100);
        const dir = (gk.team === 'left') ? { x: 1, y: (targetY - gk.y) / 300 } : { x: -1, y: (targetY - gk.y) / 300 };
        const base = gameConfig.shootPower * 0.9;
        kickBall(gk, dir, base, staminaFactor, 0.25);
        announce("Long ball!");
    }

    // possession cleared by kickBall
    beep(880, 0.05);
}



/* Goalkeeper AI: constrained to penalty box and defend there */
function aiGoalkeeper(gk, dt){
    // penalty box bounds
    const leftBoxMinX = pitch.x + 8;
    const leftBoxMaxX = pitch.x + 160;
    const rightBoxMinX = pitch.x + pitch.w - 160;
    const rightBoxMaxX = pitch.x + pitch.w - 8;

    const goalX = (gk.team === 'left') ? (leftBoxMinX + 6) : (rightBoxMaxX - 6);
    const goalY = worldCenter.y;
    const ball = state.ball;
    const inBoxX = (gk.team === 'left') ? (ball.x < pitch.x + 160) : (ball.x > pitch.x + pitch.w - 160);
    const distToBall = Math.hypot(ball.x - gk.x, ball.y - gk.y);

    // move to intercept when ball is near or fast toward goal
    if(distToBall < 160 || (inBoxX && Math.hypot(ball.vx, ball.vy) > 200 && Math.abs(ball.x - (gk.team==='left' ? pitch.x : pitch.x+pitch.w)) < 220)){
        const dir = Vec.norm({ x: ball.x - gk.x, y: ball.y - gk.y });
        gk.vx = dir.x * (gameConfig.aiSpeed * 1.05); gk.vy = dir.y * (gameConfig.aiSpeed * 1.05);
        if(distToBall < 28 && Vec.len({x:ball.vx,y:ball.vy}) < 180){
            setPossession(gk);
            beep(1200, 0.06);
        }
    } else {
        // hold near goal line within box
        const desired = { x: goalX, y: goalY + (Math.random()*12 - 6) };
        const dir = Vec.norm({ x: desired.x - gk.x, y: desired.y - gk.y });
        gk.vx = dir.x * gameConfig.aiSpeed * 0.7; gk.vy = dir.y * gameConfig.aiSpeed * 0.7;
    }

    // enforce GK staying inside penalty box
    if(gk.team === 'left'){
        gk.x = Vec.clamp(gk.x, leftBoxMinX, leftBoxMaxX);
    } else {
        gk.x = Vec.clamp(gk.x, rightBoxMinX, rightBoxMaxX);
    }
    gk.y = Vec.clamp(gk.y, pitch.y + 20, pitch.y + pitch.h - 20);

    distributeGoalkeeper(gk)
}

/* enforce GK cannot leave box for human GK <<< NEW */
function constrainGoalkeeperToBox(gk){
    const leftBoxMinX = pitch.x + 8;
    const leftBoxMaxX = pitch.x + 160;
    const rightBoxMinX = pitch.x + pitch.w - 160;
    const rightBoxMaxX = pitch.x + pitch.w - 8;
    if(gk.team === 'left'){
        gk.x = Vec.clamp(gk.x, leftBoxMinX, leftBoxMaxX);
    } else {
        gk.x = Vec.clamp(gk.x, rightBoxMinX, rightBoxMaxX);
    }
    gk.y = Vec.clamp(gk.y, pitch.y + 20, pitch.y + pitch.h - 20);
}


//2️⃣ Ball Out / Throw-In

/* ---------- Improved handleBallOut: support corner, goal-kick & reposition ---------- */
function handleBallOut() {
    const b = state.ball;
    const margin = 2;
    const leftGoalX = pitch.x;
    const rightGoalX = pitch.x + pitch.w;
    const topY = pitch.y;
    const bottomY = pitch.y + pitch.h;

    let outType = null;
    let restartPos = { x: b.x, y: b.y };
    let teamRestart = null;

    // Touchlines (side)
    if (b.y < topY - margin || b.y > bottomY + margin) {
        outType = 'throw';
        teamRestart = (state.players.find(p => p.id === state.possessionId)?.team === 'left') ? 'right' : 'left';
        restartPos.y = (b.y < topY) ? topY + 28 : bottomY - 28;
        restartPos.x = Vec.clamp(b.x, leftGoalX + 60, rightGoalX - 60);
    }

    // Goal lines (not in goal)
    else if (b.x < leftGoalX - margin || b.x > rightGoalX + margin) {
        const lastTeam = state.players.find(p => p.id === state.possessionId)?.team;
        const attackingTeam = (b.x < leftGoalX) ? 'right' : 'left';
        const defendingTeam = attackingTeam === 'left' ? 'right' : 'left';

        if (lastTeam === attackingTeam) {
            outType = 'corner';
            teamRestart = attackingTeam;
            restartPos.x = (b.x < leftGoalX) ? leftGoalX + 25 : rightGoalX - 25;
            restartPos.y = (b.y < worldCenter.y) ? topY + 25 : bottomY - 25;
        } else {
            outType = 'goalKick';
            teamRestart = defendingTeam;
            restartPos.x = (defendingTeam === 'left') ? leftGoalX + 60 : rightGoalX - 60;
            restartPos.y = worldCenter.y;
        }
    }

    if (!outType) return;

    // Set ball and stop play
    state.ball.x = restartPos.x;
    state.ball.y = restartPos.y;
    state.ball.vx = state.ball.vy = 0;
    running = false;

    // Pick taker
    let taker = null;
    if (outType === 'goalKick') {
        taker = state.players.find(p => p.team === teamRestart && p.role === 'GK');
    } else {
        taker = state.players
            .filter(p => p.team === teamRestart && p.role !== 'GK')
            .reduce((a, b) => Vec.dist(a, restartPos) < Vec.dist(b, restartPos) ? a : b);
    }

    // Arrange players
    if (outType === 'corner')
        arrangePlayersForCorner(teamRestart, restartPos.x < worldCenter.x ? 'left' : 'right');
    else if (outType === 'goalKick')
        arrangePlayersForGoalKick(teamRestart);
    else if (outType === 'throw')
        arrangePlayersForThrowIn(teamRestart, restartPos);

    // Create set piece record
    state.setPiece = {
        type: outType,
        team: teamRestart,
        pos: restartPos,
        takerId: taker ? taker.id : null,
        timer: 0,
        timeoutSeconds: 10,
        humanTaker: taker ? !!taker.isHuman : false
    };

    // Place taker and possession
    if (taker) {
        taker.x = restartPos.x;
        taker.y = restartPos.y;
        setPossession(taker);
    }

    announce(`${teamRestart} ${outType}`);
    whistleShort();

    // 🔁 Auto resume play after delay
    setTimeout(() => {
        running = true;
    }, 1200);
}


function executeSetPiece(sp){
    if(!sp) return;
    const taker = state.players.find(p => p.id === sp.takerId);

    if (sp.type === 'goalKick') {
        const gk = state.players.find(p => p.team === sp.team && p.role === 'GK');
        if (gk) {
            // if forceAI or GK AI -> distribute
            distributeGoalkeeper(gk);
        }
    } else if (sp.type === 'corner') {
        if (taker) {
            if (!taker.isHuman || sp.forceAI) {
                const targets = state.players.filter(p => p.team === sp.team && p.role !== 'GK');
                const boxTargets = targets.sort((a,b) =>
                    Vec.dist(a, {x:sp.pos.x,y:sp.pos.y}) - Vec.dist(b, {x:sp.pos.x,y:sp.pos.y})
                ).slice(0,5);
                const aim = boxTargets.length ? boxTargets[Math.floor(Math.random()*boxTargets.length)] : targets[0];
                if (aim) {
                    const lead = { x: aim.x + (aim.vx||0)*0.2, y: aim.y + (aim.vy||0)*0.2 };
                    const dir = { x: lead.x - taker.x, y: lead.y - taker.y };
                    const power = gameConfig.passPower * 1.2;
                    kickBall(taker, dir, power, (taker.stamina||gameConfig.staminaMax)/gameConfig.staminaMax, (Math.random()-0.5)*0.8);
                    taker.hasBall = false;
                }
            }
        }
    } else if (sp.type === 'throw') {
        if (taker) {
            if (!taker.isHuman || sp.forceAI) {
                if (Math.random() < 0.7) {
                    const short = pickSafeTeammate(taker, 160) || state.players.find(p => p.team===taker.team && p.role!=='GK' && p.id!==taker.id);
                    if (short) attemptPassTo(taker, short);
                } else {
                    const long = pickSafeTeammate(taker, 360) || pickPassTarget(taker) || state.players.find(p => p.team===taker.team && p.role!=='GK' && p.id!==taker.id);
                    if (long) attemptPassTo(taker, long);
                }
            }
        }
    }

    // brief delay then resume normal play
    setTimeout(()=>{ running = true; }, 250);
}




/* ---------- Arrange players for corner: attackers into box, defenders mark ---------- */
function arrangePlayersForCorner(team, side){
    const attackers = state.players.filter(p=>p.team===team && p.role!=='GK');
    const defenders = state.players.filter(p=>p.team!==team && p.role!=='GK');

    let i = 0;
    for(const a of attackers){
        if(i < 3){
            // crowd near center of penalty
            a.x = (team==='left') ? (pitch.x + 160 + Math.random()*30) : (pitch.x + pitch.w - 160 - Math.random()*30);
            a.y = worldCenter.y + (i-1)*30 + (Math.random()*40-20);
        } else if(i < 6){
            // edge of box
            a.x = (team==='left') ? (pitch.x + 160 + 60) : (pitch.x + pitch.w - 160 - 60);
            a.y = worldCenter.y + (i-4)*40 + (Math.random()*40-20);
        } else {
            // wider/outside for rebounds
            a.x = (team==='left') ? (pitch.x + 240 + Math.random()*60) : (pitch.x + pitch.w - 240 - Math.random()*60);
            a.y = worldCenter.y + (i-7)*60 + (Math.random()*40-20);
        }
        a.vx = a.vy = 0;
        i++;
    }

    for(let j=0;j<defenders.length;j++){
        const d = defenders[j];
        // mark nearest attacker
        const mark = attackers.reduce((A,B)=> Vec.dist(A,d) < Vec.dist(B,d) ? A : B);
        d.x = mark.x + (Math.random()*18-9);
        d.y = mark.y + (Math.random()*18-9);
        d.vx = d.vy = 0;
    }
}

/* ---------- Arrange for goal kick: defenders spread, attackers go forward ---------- */
function arrangePlayersForGoalKick(team){
    for(const p of state.players){
        if(p.team === team){
            if(p.role === 'GK') continue;
            // defenders: near own half
            p.x = p.homePos.x + ((team==='left') ? 40 : -40) + (Math.random()*30-15);
            p.y = p.homePos.y + (Math.random()*40-20);
            p.vx = p.vy = 0;
        } else {
            // attackers: push forward to block passing lanes
            p.x = p.homePos.x + ((team==='left') ? 80 : -80) + (Math.random()*40-20);
            p.y = p.homePos.y + (Math.random()*40-20);
            p.vx = p.vy = 0;
        }
    }
}

/* ---------- Arrange for throw-in: near the sideline and immediate support ---------- */
function arrangePlayersForThrowIn(team, pos){
    for(const p of state.players){
        if(p.team === team){
            const dist = Vec.dist(p, pos);
            if(p.role !== 'GK' && dist < 220){
                p.x = pos.x + (Math.random()*40-20);
                p.y = pos.y + (Math.random()*60-30);
            } else {
                p.x = p.homePos.x + (Math.random()*40-20);
                p.y = p.homePos.y + (Math.random()*40-20);
            }
            p.vx = p.vy = 0;
        } else {
            // defenders tighten up
            p.x = p.homePos.x + (Math.random()*40-20);
            p.y = p.homePos.y + (Math.random()*40-20);
            p.vx = p.vy = 0;
        }
    }
}


//2️⃣ Offside Rule
function checkOffside() {
    const passer = state.players.find(p => p.hasBall);
    if (!passer) return;

    const team = passer.team;
    const opponents = state.players.filter(p => p.team !== team && p.role !== 'GK');
    const lastDefX = (team === 'left')
        ? Math.min(...opponents.map(o => o.x))
        : Math.max(...opponents.map(o => o.x));

    for (const receiver of state.players.filter(p => p.team === team && p !== passer)) {
        const ahead = (team === 'left') ? receiver.x > lastDefX + 4 : receiver.x < lastDefX - 4;
        if (ahead) {
            triggerOffside(receiver);
            return;
        }
    }
}


/* ---------- Collision Resolution (unchanged) ---------- */
function resolvePlayerBallCollision(p, b){
    const dx = b.x - p.x, dy = b.y - p.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const minD = gameConfig.playerRadius + b.radius;
    if(dist < minD){
        const overlap = minD - dist;
        const nx = dx/dist, ny = dy/dist;
        b.x += nx * overlap * 0.6; b.y += ny * overlap * 0.6;

        // relative velocity toward each other
        const relVx = b.vx - p.vx, relVy = b.vy - p.vy;
        const relSpeed = Math.hypot(relVx, relVy);
        const canTake = relSpeed < 130 || p.isHuman || p.role === 'GK';
        if(canTake && Vec.dist({x:p.x,y:p.y},{x:b.x,y:b.y}) < minD * 0.9){
            state.players.forEach(pp => pp.hasBall = false);
            p.hasBall = true; state.possessionId = p.id;
            b.vx = b.vy = 0;
            return;
        }

        const impact = Math.max(0.6, Math.min(1.6, (Vec.len({x:p.vx,y:p.vy}) / 150) + 0.8));
        b.vx += nx * impact * 160;
        b.vy += ny * impact * 160;
        const lateral = (p.vx * -ny + p.vy * nx);
        b.spin += lateral * 0.002;
    }
}

function resolvePlayerVsPlayer(a,b){
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const minD = gameConfig.playerRadius * 2 - 1;
    if(dist < minD){
        const overlap = (minD - dist) / 2;
        const nx = dx / dist, ny = dy / dist;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
    }
}

/* ---------- Bounds ---------- */
function constrainToPitch(obj){
    const margin = 20;
    obj.x = Vec.clamp(obj.x, pitch.x - margin, pitch.x + pitch.w + margin);
    obj.y = Vec.clamp(obj.y, pitch.y + 10, pitch.y + pitch.h - 10);
}

/* ---------- Actions: pass & shoot (unchanged) ---------- */
/* ---------- Actions: pass & shoot (merged) ---------- */
function attemptPass(p){
    if(!p.hasBall) return;

    // choose best open teammate
    const target = pickPassTarget(p);

    if(target){
        // use centralized function to execute the pass
        attemptPassTo(p, target);
    } else {
        // fallback: lateral pass to nearest teammate
        const mates = state.players.filter(pp => pp.team === p.team && pp.id !== p.id);
        if(mates.length === 0) return;
        const nearest = mates.reduce((a,b)=> Vec.dist(a,p) < Vec.dist(b,p) ? a : b);
        attemptPassTo(p, nearest);
    }
}

function attemptPassTo(p, target){
    if(!p || !p.hasBall || !target) return;
    const leadFactor = 0.35;
    const distance = Vec.dist(p, target);
    const targetVel = { x: (target.vx||0), y: (target.vy||0) };
    const leadPos = {
        x: target.x + targetVel.x * leadFactor * (distance / 150),
        y: target.y + targetVel.y * leadFactor * (distance / 150)
    };
    const dir = { x: leadPos.x - p.x, y: leadPos.y - p.y };
    const staminaFactor = (p.stamina || gameConfig.staminaMax) / gameConfig.staminaMax;
    const power = gameConfig.passPower * (0.7 + Math.min(1, distance / 200)) * (0.6 + 0.4 * staminaFactor);

    // ✅ FIX: uncomment and use kickBall
    kickBall(p, dir, power, staminaFactor, (Math.random()-0.5)*0.6);

    p.dribbleTimer = 0;
    beep(880, 0.04);
}





function attemptShoot(p){
    if(!p || !p.hasBall) return;
    const goalCenter = (p.team === 'left') ? { x: pitch.x + pitch.w + 40, y: worldCenter.y } : { x: pitch.x - 40, y: worldCenter.y };
    const aimJitter = { x: (Math.random()*30-15), y: (Math.random()*20-10) };
    const dir = { x: goalCenter.x - p.x + aimJitter.x, y: goalCenter.y - p.y + aimJitter.y };
    const staminaFactor = (p.stamina || gameConfig.staminaMax) / gameConfig.staminaMax;
    const power = gameConfig.shootPower * (0.95 + Math.random()*0.2) * (0.6 + 0.4*staminaFactor);

    // ✅ FIX: uncomment and use kickBall
    kickBall(p, dir, power, staminaFactor, (Math.random()-0.5) * 1.4);

    p.hasBall = false;
    state.possessionId = null;
    beep(420, 0.12);
}

/* ---------- Goal detection & kickoff (unchanged, kickoff resets to homePos) ---------- */

function checkGoals() {
    const b = state.ball;
    const goalDepth = 36; // how far the net extends beyond pitch
    const inLeftGoal = (
        b.x < pitch.x - goalDepth &&
        b.y > worldCenter.y - gameConfig.goalWidth / 2 &&
        b.y < worldCenter.y + gameConfig.goalWidth / 2
    );
    const inRightGoal = (
        b.x > pitch.x + pitch.w + goalDepth &&
        b.y > worldCenter.y - gameConfig.goalWidth / 2 &&
        b.y < worldCenter.y + gameConfig.goalWidth / 2
    );

    if (goalJustScored) return;

    if (inLeftGoal || inRightGoal) {
        goalJustScored = true;
        goalDelayTimer = 0;
        running = false;

        // update score
        if (inLeftGoal) state.score.right += 1;
        if (inRightGoal) state.score.left += 1;
        updateScore();

        // announce
        const teamScored = inLeftGoal ? "Right" : "Left";
        announce(`${teamScored} team scores!`);
        whistleLong();

        // reset kickoff team
        state.kickoffTeam = inLeftGoal ? 'left' : 'right';
    }
}

function setupKickoff(team) {
    const striker = state.players.find(p =>
        p.team === team && (p.squad === 10 || p.squad === 11)
    );
    if (striker) {
        striker.x = worldCenter.x + (team === 'left' ? -10 : 10);
        striker.y = worldCenter.y;
        striker.hasBall = true;
        setPossession(striker);
        state.ball.x = striker.x;
        state.ball.y = striker.y;
        whistleLong();
        announce(`${team.toUpperCase()} team kicks off`);
    }
}


function kickoff(teamGiven){
    state.ball.x = worldCenter.x; state.ball.y = worldCenter.y; state.ball.vx = state.ball.vy = 0; state.ball.spin = 0;

    for(const p of state.players){
        p.x = p.homePos.x;
        p.y = p.homePos.y;
        p.vx = p.vy = 0;
        p.hasBall = false;
    }

    const receiver = state.players.find(pl => (teamGiven === 'left' ? pl.team === 'left' : pl.team === 'right') && !pl.isHuman && pl.role !== 'GK');
    if(receiver){ receiver.hasBall = true; state.possessionId = receiver.id; state.ball.x = receiver.x; state.ball.y = receiver.y; }
    else assignNearestToBall();

    announce('Goal for left!');
    refereeWhistle();

}




/* ---------- Rendering (draw linesmen) ---------- */
function render(){
    ctx.clearRect(0,0,W,H);

    ctx.setTransform(1, 0, 0, 1, 0, 0); // full reset — no zoom/pan
    drawPitchWorld();
    drawSpectators(state.spectatorsSeed);

    for (const p of state.players) {
        const color = p.team === 'left' ? '#2f6bfd' : '#ff5c6c';
        drawHuman(p.x, p.y, p.facing || 0, color, p.role === 'GK');

        // --- Draw jersey number ---
        ctx.save();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        ctx.strokeText(p.squad, p.x, p.y - 4); // black outline for visibility
        ctx.fillText(p.squad, p.x, p.y - 4);   // white number
        ctx.restore();
    }


    drawBall(state.ball);
    // draw linesmen
    drawLinesmanHuman(linesmen.top.x, linesmen.top.y, 0, linesmen.top.flagUp);
    drawLinesmanHuman(linesmen.bottom.x, linesmen.bottom.y, 0, linesmen.bottom.flagUp);

    const human = state.players.find(pp => pp.isHuman);
    if(human && human.hasBall){
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(human.x, human.y, gameConfig.playerRadius + 24, 0, Math.PI*2); ctx.fill();
        ctx.restore();
    }

    ctx.restore();

    if(timeEl) timeEl.textContent = formatTime(state.timeLeft);
    updateScore();
    // draw referee on top of players
    drawRefereeHuman(referee.x, referee.y, 0);
}


/* ---------- Initialization ---------- */
setup();
requestAnimationFrame(loop);

/* expose for debugging */
window.gameState = state;
window.gameConfig = gameConfig;
window.selectHumanById = selectHumanById;
