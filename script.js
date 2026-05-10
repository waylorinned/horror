const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// --- ЗВУК (Web Audio API) ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(freq, type, vol, dur) {
    if(audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
}

// --- СОСТОЯНИЕ ИГРЫ ---
const game = {
    isRunning: false,
    phase: 'NIGHT', 
    hour: 23, minute: 0,
    hunger: 100, thirst: 100, power: 100, download: 0, panic: 0,
    noise: 0,
    isHacking: false, hackPos: 0, hackDir: 1, hackSpeed: 8,
    hackAvailable: true 
};

// Игрок
const player = { x: 150, y: 150, size: 15, speed: 4.5, isHidden: false, hideType: null };

// Умный Батя
const father = { 
    x: 1000, y: 500, size: 20, speed: 3.5, 
    state: 'PATROL', targetX: 1000, targetY: 500, 
    angle: 0, fov: Math.PI / 3 
};

// Человек в Черном (Сталкер)
const stalker = { x: 900, y: 50, size: 20 };

// --- КАРТА (1500x1000) ---
const world = {
    width: 1500, height: 1000,
    objects: [
        { id: 'bed', x: 20, y: 20, w: 90, h: 120, color: '#2c3e50', label: 'Кровать' },
        { id: 'pc', x: 200, y: 20, w: 60, h: 50, color: '#16a085', label: 'ПК' },
        { id: 'wardrobe1', x: 450, y: 420, w: 80, h: 40, color: '#5d4037', label: 'Шкаф' },
        { id: 'fridge', x: 1300, y: 50, w: 70, h: 90, color: '#ecf0f1', label: 'Холодос' },
        { id: 'gen', x: 1300, y: 850, w: 100, h: 100, color: '#d35400', label: 'Генератор' },
        { id: 'note1', x: 500, y: 100, w: 20, h: 20, color: '#fff', label: 'Записка' },
        { id: 'note2', x: 800, y: 900, w: 20, h: 20, color: '#fff', label: 'Записка' }
    ],
    trapZones: [
        { x: 350, y: 400, w: 200, h: 150 } // Скрипучий паркет в коридоре
    ],
    walls: [
        { x: 300, y: 0, w: 20, h: 180 }, 
        { x: 300, y: 280, w: 20, h: 20 },
        { x: 0, y: 300, w: 320, h: 20 }, 
        // ИСПРАВЛЕНА ОГРОМНАЯ СТЕНА: Теперь тут проход!
        { x: 320, y: 300, w: 400, h: 20 }, // Левая часть коридора
        { x: 900, y: 300, w: 600, h: 20 }, // Правая часть коридора (между 720 и 900 - проход вниз)
        { x: 1100, y: 320, w: 20, h: 100 }, 
        { x: 1100, y: 520, w: 20, h: 480 }, 
        { x: 800, y: 700, w: 300, h: 20 }
    ]
};

const notesData = {
    'note1': "Они приходили днем. Люди в черных костюмах. Сказали, что мы должны отдать им дом. Я отказался. Сегодня вечером один из них стоял у моего окна...",
    'note2': "Генератор барахлит. Я запер сына в комнате. Мне кажется, я схожу с ума. Я слышу шепот в голове. Нужно защитить его... любой ценой."
};

const keys = { up: false, down: false, left: false, right: false };

function startGame() {
    audioCtx.resume();
    document.getElementById('intro-screen').classList.remove('active');
    document.getElementById('game-ui').style.display = 'flex';
    game.isRunning = true;
    resize();
    requestAnimationFrame(gameLoop);
    setInterval(updateClock, 1000); 
    setInterval(logicTick, 100);
}

function resize() {
    canvas.width = document.getElementById('game-ui').clientWidth;
    canvas.height = window.innerHeight - 220; 
}
window.addEventListener('resize', resize);

// --- УПРАВЛЕНИЕ ---
const setupBtn = (id, k) => {
    const b = document.getElementById(id);
    const press = (e) => { e.preventDefault(); keys[k] = true; };
    const release = (e) => { e.preventDefault(); keys[k] = false; };
    b.addEventListener('touchstart', press, {passive: false});
    b.addEventListener('mousedown', press);
    b.addEventListener('touchend', release);
    b.addEventListener('mouseup', release);
    b.addEventListener('mouseleave', release); 
    b.addEventListener('touchcancel', release);
};
setupBtn('btn-up', 'up'); setupBtn('btn-down', 'down');
setupBtn('btn-left', 'left'); setupBtn('btn-right', 'right');

// --- ЛОГИКА ---
function logicTick() {
    if (!game.isRunning) return;

    game.hunger -= 0.05;
    game.thirst -= 0.08;
    game.power -= 0.15;
    game.noise = Math.max(0, game.noise - 0.5);

    if (game.power > 0) game.download = Math.min(100, game.download + 0.04);
    
    // ИСПРАВЛЕНА ЛОГИКА ПОБЕДЫ
    let isMorning = (game.hour >= 8 && game.hour < 12);
    
    if (game.download >= 100 && isMorning) { 
        game.isRunning = false; 
        document.getElementById('win-screen').classList.add('active'); 
    } else if (game.download >= 100 && game.phase === 'NIGHT') {
        document.getElementById('status-msg').innerText = "ФАЙЛЫ ГОТОВЫ! ДОЖИВИ ДО УТРА!";
        document.getElementById('status-msg').style.color = "#f1c40f";
    }

    // Паника
    let distToDad = Math.hypot(player.x - father.x, player.y - father.y);
    let distToStalker = Math.hypot(player.x - stalker.x, player.y - stalker.y);
    
    if (distToStalker < 150 && player.y < 300) game.panic += 5; 
    if (distToDad < 250 && !player.isHidden) game.panic += 2;
    if (player.isHidden) game.panic = Math.max(0, game.panic - 2); 

    if (game.panic > 100) game.panic = 100;
    if (game.panic > 80 && Math.random() < 0.2) playSound(60, 'sine', 0.5, 0.3); 

    updateFatherAI();

    if (game.hunger <= 0 || game.thirst <= 0) die("ТЫ УМЕР ОТ ИСТОЩЕНИЯ");
    updateUI();
}

function updateClock() {
    if (!game.isRunning) return; 
    game.minute += 3; 
    if (game.minute >= 60) { game.minute = 0; game.hour++; if (game.hour >= 24) game.hour = 0; }
    
    // ИСПРАВЛЕНА ФАЗА ДНЯ
    if (game.hour === 8 && game.phase === 'NIGHT') {
        if (game.download >= 100) {
            game.isRunning = false; document.getElementById('win-screen').classList.add('active');
        } else {
            game.phase = 'DAY';
            father.state = 'PATROL';
            father.fov = Math.PI / 6; // Хуже видит
            document.getElementById('status-msg').innerText = "УТРО. ОН УСПОКОИЛСЯ. НО ФАЙЛЫ ЕЩЕ КАЧАЮТСЯ!";
            document.getElementById('status-msg').style.color = "#2ecc71";
            setTimeout(() => document.getElementById('status-msg').innerText = "", 5000);
        }
    }
    
    document.getElementById('game-clock').innerText = `${game.hour.toString().padStart(2, '0')}:${game.minute.toString().padStart(2, '0')}`;
}

// --- УМНЫЙ ИИ БАТИ ---
function updateFatherAI() {
    if (father.state === 'CONFUSED') {
        document.getElementById('status-msg').innerText = "Где ты...";
        if(Math.random() < 0.02) {
            father.state = 'PATROL';
            document.getElementById('status-msg').innerText = "";
        }
        return;
    }

    if (father.state === 'PATROL') {
        father.speed = game.phase === 'DAY' ? 2.5 : 3.5; // Днем ходит медленнее
        
        if (game.noise > 15 && game.phase === 'NIGHT') {
            father.targetX = player.x; father.targetY = player.y;
            document.getElementById('status-msg').innerText = "ОН ИДЕТ НА ШУМ!";
        } else if (Math.hypot(father.x - father.targetX, father.y - father.targetY) < 10) {
            father.targetX = Math.random() * world.width;
            father.targetY = Math.random() * world.height;
        }
        moveFather();

        if (!player.isHidden) {
            let dist = Math.hypot(player.x - father.x, player.y - father.y);
            if (dist < 40) die(game.phase === 'NIGHT' ? "ОН ТЕБЯ ПОЙМАЛ" : "ОН СПАЛИЛ ТЕБЯ ЗА КОМПОМ");
            
            let angleToPlayer = Math.atan2(player.y - father.y, player.x - father.x);
            let angleDiff = Math.abs(angleToPlayer - father.angle);
            if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff;
            
            if (dist < 250 && angleDiff < father.fov) {
                father.state = 'CHASING';
                if(game.phase === 'NIGHT') playSound(150, 'sawtooth', 0.3, 1);
            }
        }
    } else if (father.state === 'CHASING') {
        document.getElementById('status-msg').innerText = game.phase === 'NIGHT' ? "БЕГИ!!!" : "ОН ЗОЛ!";
        father.speed = game.phase === 'DAY' ? 4.0 : 5.5; 
        father.targetX = player.x; father.targetY = player.y;
        moveFather();
        
        if (Math.hypot(player.x - father.x, player.y - father.y) < 35) die("ОН ТЕБЯ РАЗОРВАЛ");
        
        if (player.isHidden) father.state = 'CONFUSED'; 
    }
}

function moveFather() {
    let dx = father.targetX - father.x; let dy = father.targetY - father.y;
    let dist = Math.hypot(dx, dy);
    if (dist > 0) {
        father.x += (dx/dist) * father.speed;
        father.y += (dy/dist) * father.speed;
        father.angle = Math.atan2(dy, dx); 
    }
}

// --- ВЗАИМОДЕЙСТВИЕ И УКРЫТИЯ ---
document.getElementById('btn-interact').onclick = () => {
    if (player.isHidden) {
        player.isHidden = false;
        player.x += 40; 
        document.getElementById('btn-hide').style.display = 'none';
        return;
    }

    world.objects.forEach(obj => {
        let dist = Math.hypot(player.x - (obj.x + obj.w/2), player.y - (obj.y + obj.h/2));
        if (dist < 80) {
            if (obj.id === 'fridge') { game.hunger = 100; game.thirst = 100; game.noise += 25; playSound(200, 'square', 0.1, 0.2); }
            if (obj.id === 'gen') { game.power = 100; game.noise += 30; playSound(50, 'sine', 0.3, 0.5); }
            if (obj.id.startsWith('note')) {
                document.getElementById('note-overlay').classList.add('active');
                document.getElementById('note-text').innerText = notesData[obj.id];
            }
        }
    });
};

function closeNote() { document.getElementById('note-overlay').classList.remove('active'); }

document.getElementById('btn-hide').onclick = () => {
    world.objects.forEach(obj => {
        if(obj.id === 'bed' || obj.id.startsWith('wardrobe')) {
            if (Math.hypot(player.x - (obj.x + obj.w/2), player.y - (obj.y + obj.h/2)) < 90) {
                player.isHidden = true;
                player.hideType = obj.id;
                player.x = obj.x + obj.w/2; player.y = obj.y + obj.h/2;
                document.getElementById('btn-hide').style.display = 'none';
                game.noise = 0;
            }
        }
    });
};

// --- ВЗЛОМ ПК ---
document.getElementById('btn-hack').onclick = () => {
    if (!game.hackAvailable) return;
    game.isHacking = true;
    keys.up = keys.down = keys.left = keys.right = false; 
    document.getElementById('hack-overlay').classList.add('active');
    hackLoop();
};

function hackLoop() {
    if(!game.isHacking) return;
    game.hackPos += game.hackSpeed * game.hackDir;
    if(game.hackPos > 290 || game.hackPos < 0) game.hackDir *= -1;
    document.getElementById('hack-cursor').style.left = game.hackPos + 'px';
    requestAnimationFrame(hackLoop);
}

function stopHackCursor() {
    game.isHacking = false;
    game.hackAvailable = false; 
    document.getElementById('hack-overlay').classList.remove('active');
    document.getElementById('btn-hack').style.display = 'none';
    
    if(game.hackPos >= 120 && game.hackPos <= 170) {
        game.download += 25; 
        document.getElementById('status-msg').innerText = "ВЗЛОМ УСПЕШЕН!";
        document.getElementById('status-msg').style.color = "#2ecc71";
    } else {
        game.noise += 100; 
        playSound(400, 'square', 0.5, 1);
        document.getElementById('status-msg').innerText = "ОШИБКА! ТЫ РАЗБУДИЛ ЕГО!";
        document.getElementById('status-msg').style.color = "red";
    }
    setTimeout(() => { if(!game.isHacking) document.getElementById('status-msg').innerText = ""; }, 2000);
}

function closeHack() { 
    game.isHacking = false; 
    document.getElementById('hack-overlay').classList.remove('active'); 
}

// --- ГРАФИКА И ДВИЖЕНИЕ ---
function gameLoop() {
    if (!game.isRunning) return; 
    
    if (!game.isHacking && !player.isHidden) {
        let nextX = player.x; let nextY = player.y;
        
        let curSpeed = player.speed - (game.panic / 100); 

        if (keys.up) nextY -= curSpeed;
        if (keys.down) nextY += curSpeed;
        if (keys.left) nextX -= curSpeed;
        if (keys.right) nextX += curSpeed;
        
        if (nextX < player.size) nextX = player.size;
        if (nextX > world.width - player.size) nextX = world.width - player.size;
        if (nextY < player.size) nextY = player.size;
        if (nextY > world.height - player.size) nextY = world.height - player.size;

        if (keys.up || keys.down || keys.left || keys.right) game.noise += 0.3;

        let canMove = true;
        world.walls.forEach(w => {
            if (nextX + player.size > w.x && nextX - player.size < w.x + w.w &&
                nextY + player.size > w.y && nextY - player.size < w.y + w.h) {
                canMove = false;
            }
        });
        
        if (canMove) { player.x = nextX; player.y = nextY; }

        world.trapZones.forEach(z => {
            if (player.x > z.x && player.x < z.x + z.w && player.y > z.y && player.y < z.y + z.h) {
                if (keys.up || keys.down || keys.left || keys.right) {
                    game.noise += 1.5; 
                    if(Math.random() < 0.1) playSound(100, 'sawtooth', 0.1, 0.1); 
                }
            }
        });

        let nearHide = false;
        let nearPC = false;
        world.objects.forEach(obj => {
            let d = Math.hypot(player.x - (obj.x + obj.w/2), player.y - (obj.y + obj.h/2));
            if ((obj.id === 'bed' || obj.id.startsWith('wardrobe')) && d < 90) nearHide = true;
            if (obj.id === 'pc' && d < 80) nearPC = true;
        });
        
        document.getElementById('btn-hide').style.display = nearHide ? 'block' : 'none';
        document.getElementById('btn-hack').style.display = (nearPC && game.hackAvailable) ? 'block' : 'none';
    }

    draw(); 
    requestAnimationFrame(gameLoop); 
}

function draw() {
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width/2 - player.x, canvas.height/2 - player.y);

    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, world.width, world.height);
    
    ctx.fillStyle = '#2a1b15';
    world.trapZones.forEach(z => ctx.fillRect(z.x, z.y, z.w, z.h));

    ctx.fillStyle = '#333';
    world.walls.forEach(w => ctx.fillRect(w.x, w.y, w.w, w.h));

    world.objects.forEach(obj => {
        ctx.fillStyle = obj.color;
        ctx.fillRect(obj.x, obj.y, obj.w, obj.h);
        ctx.fillStyle = '#fff'; ctx.font = '14px Arial'; ctx.fillText(obj.label, obj.x + 5, obj.y + 20);
    });

    ctx.fillStyle = '#000';
    ctx.fillRect(stalker.x - 10, stalker.y - 10, 20, 40);
    ctx.fillStyle = '#fff'; 
    ctx.beginPath(); ctx.arc(stalker.x, stalker.y - 15, 8, 0, Math.PI*2); ctx.fill();

    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(father.x, father.y, father.size, 0, Math.PI*2); ctx.fill();
    
    if (game.phase === 'NIGHT') {
        ctx.fillStyle = '#f00'; 
        ctx.beginPath(); ctx.arc(father.x - 7, father.y - 5, 3, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(father.x + 7, father.y - 5, 3, 0, Math.PI*2); ctx.fill();
    } else {
        ctx.fillStyle = '#fff'; 
        ctx.beginPath(); ctx.arc(father.x - 7, father.y - 5, 2, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(father.x + 7, father.y - 5, 2, 0, Math.PI*2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.moveTo(father.x, father.y);
    ctx.arc(father.x, father.y, 250, father.angle - father.fov, father.angle + father.fov);
    ctx.lineTo(father.x, father.y);
    ctx.fill();

    if (!player.isHidden) {
        ctx.fillStyle = '#3498db';
        ctx.beginPath(); ctx.arc(player.x, player.y, player.size, 0, Math.PI*2); ctx.fill();
    }

    // Тьма работает только ночью!
    if (game.phase === 'NIGHT') {
        let lightRange = game.power > 0 ? 180 : 80;
        if (player.isHidden && player.hideType.startsWith('wardrobe')) lightRange = 20; 
        else if (player.isHidden) lightRange = 50; 

        ctx.globalCompositeOperation = 'destination-in';
        let grad = ctx.createRadialGradient(player.x, player.y, 10, player.x, player.y, lightRange);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0.1)'); 
        ctx.fillStyle = grad;
        
        if(player.isHidden && player.hideType.startsWith('wardrobe')) {
            ctx.fillRect(player.x - 10, player.y - 100, 20, 200);
        } else {
            ctx.fillRect(player.x - canvas.width, player.y - canvas.height, canvas.width*2, canvas.height*2);
        }
        
        ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();
}

function updateUI() {
    document.getElementById('hunger-bar').style.width = game.hunger + '%';
    document.getElementById('thirst-bar').style.width = game.thirst + '%';
    document.getElementById('power-bar').style.width = game.power + '%';
    document.getElementById('panic-bar').style.width = game.panic + '%';
    document.getElementById('download-percent').innerText = Math.floor(game.download);
    document.getElementById('panic-vignette').style.boxShadow = `inset 0 0 ${game.panic * 1.5}px rgba(255,0,0,${game.panic/100})`;
}

function die(msg) {
    if (player.isDead) return;
    player.isDead = true;
    game.isRunning = false;
    playSound(40, 'sawtooth', 0.8, 3);
    document.getElementById('game-ui').style.display = 'none';
    document.getElementById('jumpscare').classList.add('active');
    document.querySelector('.blood').innerText = msg;
}

window.onresize = resize;
