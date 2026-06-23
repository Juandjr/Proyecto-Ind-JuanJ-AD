require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { Worker } = require('worker_threads');

const db = require('./db');
const logger = require('./logger');
const authRoutes = require('./routes/auth.routes');
const gameRoutes = require('./routes/game.routes');
const authService = require('./services/auth.service');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
    cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

// Connect DB (non-blocking - server runs even if DB fails for development)
let dbConnected = false;
db.connect()
    .then(() => {
        dbConnected = true;
        logger.info('Database connection established');
    })
    .catch(err => {
        logger.warn('Database connection failed - running in degraded mode', { error: err.message });
    });

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ ok: true, dbConnected });
});

// Mount routes
app.use('/api/auth', authRoutes);
app.use('/api', gameRoutes);

/*
| UTILIDADES
*/

function generateResourceId() {
    return `resource_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

/*
| ESTADO GLOBAL
*/

const players = {};

const worldState = {
    dayNight: 'DAY',
    resources: [],
    fire: {
        x: 640,
        y: 360,
        radius: 70,
        intensity: 100,
        maxIntensity: 100
    },
    nightCount: 0
};

// Enemies in the world - spawn on opposite side (right side)
worldState.enemies = [
    {
        id: 'enemy_1',
        x: 1200,
        y: 360,
        baseSpeed: 1.8,
        visible: false // Start hidden (only visible at night)
    }
];

/*
| WORKER THREAD
*/

const entornoWorker = new Worker('./entorno-worker.js');

entornoWorker.on('message', (message) => {
    switch (message.type) {
        case 'DAY_NIGHT':
            worldState.dayNight = message.payload;
            if (message.payload === 'NIGHT') {
                worldState.nightCount++;
                // Increase enemy speed by 0.1 each night
                worldState.enemies.forEach(enemy => {
                    enemy.baseSpeed += 0.1;
                });
                // Make enemies visible at night
                worldState.enemies.forEach(enemy => {
                    enemy.visible = true;
                });
            } else {
                // Hide enemies during day
                worldState.enemies.forEach(enemy => {
                    enemy.visible = false;
                });
            }
            io.emit('dayNightChanged', worldState.dayNight);
            io.emit('enemiesUpdated', worldState.enemies);
            break;
        case 'RESOURCE_CREATED': {
            // Only create resources during day
            if (worldState.dayNight === 'DAY') {
                const resource = { id: generateResourceId(), ...message.payload };
                worldState.resources.push(resource);
                io.emit('resourceCreated', resource);
            }
            break;
        }
    }
});

setInterval(() => {
    if (worldState.fire.intensity > 0) {
        worldState.fire.intensity = clamp(worldState.fire.intensity - 3, 0, worldState.fire.maxIntensity);
        io.emit('fireUpdated', worldState.fire);
    }
}, 5000);

setInterval(() => {
    logger.info(`Fogata - intensidad actual: ${worldState.fire.intensity}`);
}, 5000);

/*
| SOCKETS
*/

io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error')); // require token for socket connections
    try {
        const payload = authService.verifyToken(token);
        socket.user = { id: payload.sub, username: payload.username };
        next();
    } catch (err) {
        logger.warn('Socket JWT invalid', { err: err.message });
        return next(new Error('Authentication error'));
    }
});

io.on('connection', (socket) => {
    logger.info(`Jugador conectado: ${socket.id}`, { user: socket.user });

    players[socket.id] = { id: socket.id, x: 100, y: 100, collected: 0, score: 0, username: socket.user && socket.user.username };

    socket.emit('initialWorldState', {
        players,
        resources: worldState.resources,
        dayNight: worldState.dayNight,
        fire: worldState.fire,
        enemies: worldState.enemies
    });

    io.emit('playersUpdated', players);

    socket.on('playerMove', (position) => {
        if (!players[socket.id]) return;
        players[socket.id].x = position.x;
        players[socket.id].y = position.y;
        io.emit('playersUpdated', players);
    });

    socket.on('resourceCollected', (data) => {
        if (!data.resourceId) return;
        worldState.resources = worldState.resources.filter(r => r.id !== data.resourceId);
        if (players[socket.id]) players[socket.id].collected = (players[socket.id].collected || 0) + 1;
        io.emit('resourceCollected', { playerId: socket.id, resourceId: data.resourceId });
        io.emit('playersUpdated', players);
        logger.info(`Jugador ${socket.id} recolectó un recurso`);
    });

    socket.on('depositResources', () => {
        if (!players[socket.id]) return;
        const inventory = players[socket.id].collected || 0;
        if (inventory <= 0) return;
        const points = inventory * 10;
        players[socket.id].score = (players[socket.id].score || 0) + points;
        players[socket.id].collected = 0;
        worldState.fire.intensity = clamp(worldState.fire.intensity + inventory * 12, 0, worldState.fire.maxIntensity);
        io.emit('playersUpdated', players);
        io.emit('fireUpdated', worldState.fire);
        logger.info(`Jugador ${socket.id} depositó ${inventory} recursos y ganó ${points} puntos`);
        logger.info(`Fogata - nueva intensidad: ${worldState.fire.intensity}`);
    });

    socket.emit('enemiesUpdated', worldState.enemies);

    socket.on('disconnect', () => {
        logger.info(`Jugador desconectado: ${socket.id}`);
        delete players[socket.id];
        io.emit('playersUpdated', players);
    });
});

server.listen(PORT, () => {
    logger.info(`Servidor iniciado en puerto ${PORT}`);
});

// Enemy AI loop: evaluate movement every 500ms
setInterval(() => {
    const enemies = worldState.enemies;
    const playerList = Object.values(players);

    if (!enemies || enemies.length === 0) return;
    if (worldState.dayNight === 'DAY') return; // Enemies don't move during day
    if (!playerList || playerList.length === 0) return;

    enemies.forEach(enemy => {
        if (!enemy.visible) return; // Skip if enemy is not visible
        
        let nearest = null;
        let minDistSq = Infinity; // Usamos distancia al cuadrado para mejorar rendimiento
        let targetDx = 0;
        let targetDy = 0;

        // 1. Encontrar al jugador más cercano
        playerList.forEach(p => {
            const dx = (p.x || 0) - enemy.x;
            const dy = (p.y || 0) - enemy.y;
            const distSq = dx * dx + dy * dy; // Evitamos Math.sqrt aquí

            if (distSq < minDistSq) {
                minDistSq = distSq;
                nearest = p;
                targetDx = dx;
                targetDy = dy;
            }
        });

        if (!nearest) return;

        // 2. Calcular velocidad final
        let speed = enemy.baseSpeed || 25.0; // Sigue siendo alta y agresiva
        if ((worldState.fire.intensity || 0) <= 0) {
            speed *= 2.0; 
        }

        // 3. Calcular la distancia real una sola vez
        const actualDist = Math.sqrt(minDistSq);

        // --- EL CAMBIO CRÍTICO: Evitar que el enemigo "orbite" o se pase de largo ---
        if (actualDist <= speed) {
            // Si está lo suficientemente cerca, va directo a la posición exacta del jugador
            enemy.x = nearest.x || 0;
            enemy.y = nearest.y || 0;
            enemy.targetId = nearest.id;

            // Retarget to the next nearest player if available
            let nextNearest = null;
            let nextMinDistSq = Infinity;
            playerList.forEach(p => {
                if (p.id === nearest.id) return;
                const dx = (p.x || 0) - enemy.x;
                const dy = (p.y || 0) - enemy.y;
                const distSq = dx * dx + dy * dy;
                if (distSq < nextMinDistSq) {
                    nextMinDistSq = distSq;
                    nextNearest = p;
                }
            });

            if (nextNearest) {
                enemy.targetId = nextNearest.id;
            }
        } else {
            // Movimiento normal normalizado si está lejos
            const nx = targetDx / actualDist;
            const ny = targetDy / actualDist;

            enemy.x += nx * speed;
            enemy.y += ny * speed;
            enemy.targetId = nearest.id;
        }
    });

    io.emit('enemiesUpdated', worldState.enemies);

}, 50);