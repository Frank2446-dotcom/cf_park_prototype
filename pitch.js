//pitch.js
/* ---------- Pitch and Ball Drawing ---------- */
function drawBall(b){
    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = '#fff';
    ctx.arc(b.x, b.y, gameConfig.ballRadius, 0, Math.PI*2);
    ctx.fill();
    ctx.strokeStyle = '#0003';
    ctx.stroke();
    ctx.restore();
}



/* pitch/world draw (improved circular marks) */
function drawPitchWorld() {
    // Grass background
    ctx.fillStyle = '#2f9e44';
    ctx.fillRect(pitch.x, pitch.y, pitch.w, pitch.h);

    // Light pitch stripes
    for (let i = 0; i < 12; i++) {
        ctx.fillStyle = (i % 2 === 0)
            ? 'rgba(0,0,0,0.02)'
            : 'rgba(255,255,255,0.02)';
        ctx.fillRect(pitch.x, pitch.y + i * (pitch.h / 12), pitch.w, pitch.h / 12);
    }

    // Outer boundaries + mid line + circle
    ctx.strokeStyle = '#ffffffcc';
    ctx.lineWidth = 3;
    ctx.strokeRect(pitch.x, pitch.y, pitch.w, pitch.h);
    ctx.beginPath();
    ctx.moveTo(worldCenter.x, pitch.y);
    ctx.lineTo(worldCenter.x, pitch.y + pitch.h);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(worldCenter.x, worldCenter.y, 80, 0, Math.PI * 2);
    ctx.stroke();

    // ✅ Center mark as circular ring (not a dot)
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(worldCenter.x, worldCenter.y, 10, 0, Math.PI * 2);
    ctx.stroke();

    // Penalty boxes (18-yard)
    ctx.lineWidth = 2;
    ctx.strokeRect(pitch.x, worldCenter.y - 160, 160, 320);
    ctx.strokeRect(pitch.x + pitch.w - 160, worldCenter.y - 160, 160, 320);

    // Small goal box markings (6-yard)
    ctx.strokeRect(pitch.x, worldCenter.y - 60, 60, 120);
    ctx.strokeRect(pitch.x + pitch.w - 60, worldCenter.y - 60, 60, 120);

    // ✅ Penalty spot circles (small circular marks)
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pitch.x + 120, worldCenter.y, 10, 0, Math.PI * 2); // left penalty mark
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pitch.x + pitch.w - 120, worldCenter.y, 10, 0, Math.PI * 2); // right penalty mark
    ctx.stroke();

    // Goal areas (light transparent shade)
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(pitch.x - 36, worldCenter.y - gameConfig.goalWidth / 2, 36, gameConfig.goalWidth);
    ctx.fillRect(pitch.x + pitch.w, worldCenter.y - gameConfig.goalWidth / 2, 36, gameConfig.goalWidth);
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 2;
    ctx.strokeRect(pitch.x - 36, worldCenter.y - gameConfig.goalWidth / 2, 36, gameConfig.goalWidth);
    ctx.strokeRect(pitch.x + pitch.w, worldCenter.y - gameConfig.goalWidth / 2, 36, gameConfig.goalWidth);
    ctx.restore();
}










/* Spectators draw — realistic animated crowd around the whole pitch */
function drawSpectators(seed) {
    const rnd = (n) => {
        seed = (seed * 9301 + 49297) % 233280;
        return Math.abs(seed / 233280) * n;
    };

    const rows = gameConfig.spectatorRows || 8;
    const cols = gameConfig.spectatorCols || 100;
    const t = performance.now() / 600; // time for animation

    const colorPal = ['#ffd43b', '#ff7a7a', '#9be56b', '#9bd3ff', '#d9a3ff', '#ffffff'];
    const skinColors = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524'];

    ctx.save();

    const sides = [
        {   // top stand
            startX: pitch.x - 80,
            startY: pitch.y - 80,
            width: pitch.w + 160,
            height: 60,
            dir: 'top'
        },
        {   // bottom stand
            startX: pitch.x - 80,
            startY: pitch.y + pitch.h + 20,
            width: pitch.w + 160,
            height: 60,
            dir: 'bottom'
        },
        {   // left stand
            startX: pitch.x - 100,
            startY: pitch.y - 20,
            width: 80,
            height: pitch.h + 40,
            dir: 'left'
        },
        {   // right stand
            startX: pitch.x + pitch.w + 20,
            startY: pitch.y - 20,
            width: 80,
            height: pitch.h + 40,
            dir: 'right'
        }
    ];

    for (const st of sides) {
        ctx.fillStyle = '#162b44';
        ctx.fillRect(st.startX, st.startY, st.width, st.height);

        const spectatorsAcross =
            st.dir === 'left' || st.dir === 'right' ? rows : cols;
        const spectatorsDeep =
            st.dir === 'left' || st.dir === 'right' ? cols / 3 : rows;

        for (let r = 0; r < spectatorsDeep; r++) {
            for (let c = 0; c < spectatorsAcross; c++) {
                let cx, cy;
                if (st.dir === 'top' || st.dir === 'bottom') {
                    cx = st.startX + 10 + (c / spectatorsAcross) * (st.width - 20) + rnd(4) - 2;
                    cy = st.startY + 10 + r * ((st.height - 15) / spectatorsDeep) + rnd(3) - 1;
                    if (st.dir === 'bottom') cy += 10;
                } else {
                    cy = st.startY + 10 + (c / spectatorsAcross) * (st.height - 20) + rnd(4) - 2;
                    cx = st.startX + 10 + r * ((st.width - 15) / spectatorsDeep) + rnd(3) - 1;
                    if (st.dir === 'right') cx += 10;
                }

                const shirtColor = colorPal[Math.floor(rnd(colorPal.length))];
                const headColor = skinColors[Math.floor(rnd(skinColors.length))];
                const wave = Math.sin(t + c * 0.3 + r * 0.7) * 4;
                const armUp = Math.sin(t * 2 + c * 0.5) > 0.4;

                // Draw body
                ctx.fillStyle = shirtColor;
                if (st.dir === 'left' || st.dir === 'right') {
                    ctx.fillRect(cx - 2, cy, 4, 8);
                } else {
                    ctx.fillRect(cx - 2, cy, 4, 8);
                }

                // Draw head
                ctx.beginPath();
                ctx.arc(cx, cy - 3, 2, 0, Math.PI * 2);
                ctx.fillStyle = headColor;
                ctx.fill();

                // Draw arms
                ctx.strokeStyle = headColor;
                ctx.lineWidth = 1;
                ctx.beginPath();
                if (armUp) {
                    ctx.moveTo(cx - 2, cy + 1);
                    ctx.lineTo(cx - 5, cy - 6 - wave);
                    ctx.moveTo(cx + 2, cy + 1);
                    ctx.lineTo(cx + 5, cy - 6 - wave);
                } else {
                    ctx.moveTo(cx - 2, cy + 1);
                    ctx.lineTo(cx - 5, cy - 1 + wave);
                    ctx.moveTo(cx + 2, cy + 1);
                    ctx.lineTo(cx + 5, cy - 1 + wave);
                }
                ctx.stroke();
            }
        }
    }

    ctx.restore();
}
