// game_control.js
const enableTouchEl = document.getElementById('enableTouch');

window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

/* Gamepad */
window.addEventListener('gamepadconnected', e => { gpState.connected = true; console.log('Gamepad connected'); });
window.addEventListener('gamepaddisconnected', e => { gpState.connected = false; console.log('Gamepad disconnected'); });

/* Touch toggle UI */
enableTouchEl && enableTouchEl.addEventListener('change', e => {
    touchEnabled = !!e.target.checked;
    if(touchEnabled) enableTouchUI(); else disableTouchUI();
});

/* Replay and Restart buttons */
replayBtnEl && replayBtnEl.addEventListener('click', ()=>{ if(!replay.playing) playReplay(); });
restartBtnEl && restartBtnEl.addEventListener('click', ()=>{ setup(); lastTime = 0; if(!running){ running = true; requestAnimationFrame(loop); } });
startBtnEl && startBtnEl.addEventListener('click', () => {
    if(!running){
        running = true;
        lastTime = 0;
        requestAnimationFrame(loop);
        announce("Kick off!");
    }
});


/* AI toggle button (unchanged) */
aiToggleEl && aiToggleEl.addEventListener('click', ()=>{
    autoPlay = !autoPlay;
    if(autoPlay){
        state.players.forEach(p => p.isHuman = false); // all AI
        aiToggleEl.textContent = 'Auto Play: ON';
        announce('Auto Play enabled');
    } else {
        aiToggleEl.textContent = 'Auto Play: OFF';
        announce('Auto Play disabled. Press 1–11 to control a player.');
    }

});

/* ---------- Touch joystick implementation (unchanged) ---------- */
function enableTouchUI(){
    if(document.getElementById('touchPad')) return;
    const pad = document.createElement('div');
    pad.id = 'touchPad';
    pad.className = 'touchpad';
    pad.style.position = 'absolute';
    pad.style.left = '22px';
    pad.style.bottom = '22px';
    pad.style.width = '180px';
    pad.style.height = '180px';
    pad.style.borderRadius = '12px';
    pad.style.display = 'flex';
    pad.style.alignItems = 'center';
    pad.style.justifyContent = 'center';
    pad.style.zIndex = 9999;
    pad.style.opacity = 0.95;
    pad.style.userSelect = 'none';
    pad.innerHTML = '<div style="font-size:12px;color:#9fb7d8">Touch joystick</div>';
    document.body.appendChild(pad);

    pad.addEventListener('pointerdown', e => { touchInput.active = true; updateTouch(e, pad); pad.setPointerCapture(e.pointerId); });
    pad.addEventListener('pointermove', e => { if(touchInput.active) updateTouch(e, pad); });
    pad.addEventListener('pointerup', e => { touchInput.active = false; touchInput.x = 0; touchInput.y = 0; pad.releasePointerCapture(e.pointerId); });
}
function disableTouchUI(){ const p = document.getElementById('touchPad'); if(p) p.remove(); touchInput = { x:0, y:0, active:false }; }
function updateTouch(e, pad){
    const r = pad.getBoundingClientRect();
    const cx = r.left + r.width/2, cy = r.top + r.height/2;
    let nx = (e.clientX - cx) / (r.width/2);
    let ny = (e.clientY - cy) / (r.height/2);
    nx = Vec.clamp(nx, -1, 1); ny = Vec.clamp(ny, -1, 1);
    touchInput.x = nx; touchInput.y = -ny;
}








/* ---------- Replay (unchanged) ---------- */
function recordReplayFrame(){
    if(replay.playing) return;
    const snap = {
        t: Date.now(),
        ball: { x: state.ball.x, y: state.ball.y, vx: state.ball.vx, vy: state.ball.vy, spin: state.ball.spin },
        players: state.players.map(p => ({ id: p.id, x: p.x, y: p.y, team: p.team, hasBall: p.hasBall }))
    };
    replay.buffer.push(snap);
    if(replay.buffer.length > replay.maxFrames) replay.buffer.shift();
}
function playReplay(){
    if(replay.buffer.length === 0) return;
    replay.playing = true;
    announce('Playing replay');
    const frames = [...replay.buffer];
    let idx = 0;
    const iv = setInterval(()=>{
        if(idx >= frames.length){ clearInterval(iv); replay.playing = false; announce('Replay end'); return; }
        renderSnapshot(frames[idx++]);
    }, 1000/30);
}
function renderSnapshot(f){
    ctx.save();
    ctx.clearRect(0,0,W,H);
    const camX = f.ball.x, camY = f.ball.y;
    const zoom = 0.7;
    ctx.translate(W/2, H/2); ctx.scale(zoom,zoom); ctx.translate(-camX, -camY);
    drawPitchWorld();
    for(const p of f.players) drawPlayerSprite(p.x, p.y, p.team==='left'? '#2f6bfd' : '#ff5c6c', p.hasBall);
    drawBallAt(f.ball.x, f.ball.y);
    ctx.restore();
}

