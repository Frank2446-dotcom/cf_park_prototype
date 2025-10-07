/* ---------- Realistic Character Drawing ---------- */
//players.js
// functions to draw human-like characters for players, referees, linesmen

function drawHuman(x, y, facing, teamColor, isGoalkeeper = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(facing);

    // scale body slightly
    const scale = 1.0;

    // body proportions
    const bodyW = 10 * scale;
    const bodyH = 24 * scale;
    const headR = 6 * scale;
    const legL = 14 * scale;
    const armL = 10 * scale;

    // ---- SHIRT / BODY ----
    ctx.fillStyle = teamColor;
    ctx.beginPath();
    ctx.roundRect(-bodyW/2, -bodyH/2, bodyW, bodyH, 4);
    ctx.fill();

    // ---- SHORTS ----
    ctx.fillStyle = isGoalkeeper ? '#111' : '#fff';
    ctx.fillRect(-bodyW/2, bodyH/4, bodyW, bodyH/4);

    // ---- LEGS ----
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-bodyW/4, bodyH/2);
    ctx.lineTo(-bodyW/4, bodyH/2 + legL);
    ctx.moveTo(bodyW/4, bodyH/2);
    ctx.lineTo(bodyW/4, bodyH/2 + legL);
    ctx.stroke();

    // ---- ARMS ----
    ctx.beginPath();
    ctx.moveTo(-bodyW/2, -bodyH/4);
    ctx.lineTo(-bodyW/2 - armL, -bodyH/4 + 3);
    ctx.moveTo(bodyW/2, -bodyH/4);
    ctx.lineTo(bodyW/2 + armL, -bodyH/4 + 3);
    ctx.stroke();

    // ---- HEAD ----
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath();
    ctx.arc(0, -bodyH/2 - headR * 0.6, headR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawRefereeHuman(x, y, facing) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(facing);

    const bodyW = 10, bodyH = 24, headR = 6;

    // black kit
    ctx.fillStyle = '#000';  // pure black shirt
    ctx.beginPath();
    ctx.roundRect(-bodyW/2, -bodyH/2, bodyW, bodyH, 4);
    ctx.fill();

    // yellow stripes
    ctx.fillStyle = 'yellow';
    ctx.fillRect(-bodyW/2, -bodyH/4, bodyW, 2);
    ctx.fillRect(-bodyW/2, 2, bodyW, 2);

    // head
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath();
    ctx.arc(0, -bodyH/2 - headR * 0.6, headR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawLinesmanHuman(x, y, facing, flagUp) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(facing);

    const bodyW = 8, bodyH = 20, headR = 5;

    // uniform (black top)
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.roundRect(-bodyW/2, -bodyH/2, bodyW, bodyH, 3);
    ctx.fill();

    // head
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath();
    ctx.arc(0, -bodyH/2 - headR * 0.6, headR, 0, Math.PI * 2);
    ctx.fill();

    // flag
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bodyW/2, -bodyH/3);
    ctx.lineTo(bodyW/2 + 10, -bodyH/3 - 10);
    ctx.stroke();

    if(flagUp){
        ctx.fillStyle = 'orange';
        ctx.fillRect(bodyW/2 + 2, -bodyH/3 - 12, 8, 8);
        ctx.fillStyle = 'yellow';
        ctx.fillRect(bodyW/2 + 8, -bodyH/3 - 12, 8, 8);
    } else {
        ctx.fillStyle = 'yellow';
        ctx.fillRect(bodyW/2 + 2, -bodyH/3 - 5, 8, 8);
        ctx.fillStyle = 'orange';
        ctx.fillRect(bodyW/2 + 8, -bodyH/3 - 5, 8, 8);
    }

    ctx.restore();
}
