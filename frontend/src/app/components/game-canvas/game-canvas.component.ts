import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  HostListener,
  Output,
  EventEmitter
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { GameSocketService } from '../../services/game-socket.service';

@Component({
  selector: 'app-game-canvas',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game-canvas.component.html',
  styleUrls: ['./game-canvas.component.css']
})
export class GameCanvasComponent implements AfterViewInit {

  @Output() returnToMenu = new EventEmitter<void>();

  @ViewChild('gameCanvas')
  canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;

  private player = {
    x: 100,
    y: 100,
    width: 20,
    height: 20
  };

  private canvasWidth = 1280;
  private canvasHeight = 720;
  private playerId: string = '';
  private collectionRadius: number = 30;
  private fireDepositCooldown = false;

  players: any = {};
  resources: any[] = [];
  resourcesCollected: any = {};
  fire: any = {
    x: 640,
    y: 360,
    radius: 70,
    intensity: 100
  };
  enemies: any[] = [];
  // Players marked as removed after being caught by an enemy
  deadPlayers: Set<string> = new Set();

  dayNight = 'DAY';
  decorations: any[] = [];
  gameOver = false;
  scoreAtDeath = 0;
  deathMessage = '';

  constructor(
    private gameSocket: GameSocketService
  ) { }

  ngAfterViewInit(): void {

    const canvas = this.canvasRef.nativeElement;

    this.ctx = canvas.getContext('2d')!;

    this.generateDecorations();

    this.gameSocket.connect();

    this.subscribeSockets();

    // Obtener el ID del socket después de la conexión
    setTimeout(() => {
      this.playerId = this.gameSocket.getSocketId() || '';
      if (this.playerId && !this.resourcesCollected[this.playerId]) {
        this.resourcesCollected[this.playerId] = 0;
      }
    }, 200);

    this.gameLoop();
  }

  private generateDecorations(): void {
    this.decorations = [];
    const types = ['tree', 'rock', 'grass'];
    // Generar 25 elementos decorativos fuera del radio de la fogata
    for (let i = 0; i < 25; i++) {
      const x = Math.random() * this.canvasWidth;
      const y = Math.random() * this.canvasHeight;

      // Mantener libre el centro para la fogata
      const dx = x - this.fire.x;
      const dy = y - this.fire.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < 110) {
        i--;
        continue;
      }

      const type = types[Math.floor(Math.random() * types.length)];
      const size = 12 + Math.random() * 14;
      this.decorations.push({ x, y, type, size });
    }
  }

  private drawDecorations(): void {
    this.decorations.forEach(dec => {
      if (dec.type === 'tree') {
        // Tronco plano
        this.ctx.fillStyle = '#6d4c41';
        this.ctx.fillRect(dec.x - 3, dec.y, 6, dec.size * 0.8);
        
        // Hojas planas (copa)
        this.ctx.beginPath();
        this.ctx.fillStyle = this.dayNight === 'DAY' ? '#2ecc71' : '#1b8a4f';
        this.ctx.arc(dec.x, dec.y - 4, dec.size * 0.7, 0, Math.PI * 2);
        this.ctx.fill();
      } else if (dec.type === 'rock') {
        // Roca plana
        this.ctx.beginPath();
        this.ctx.fillStyle = this.dayNight === 'DAY' ? '#bdc3c7' : '#7f8c8d';
        this.ctx.arc(dec.x, dec.y, dec.size * 0.5, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Sombra plana de la roca
        this.ctx.beginPath();
        this.ctx.fillStyle = this.dayNight === 'DAY' ? '#95a5a6' : '#5d6868';
        this.ctx.arc(dec.x - 2, dec.y - 1, dec.size * 0.3, 0, Math.PI * 2);
        this.ctx.fill();
      } else if (dec.type === 'grass') {
        // Mechón de hierba plano
        this.ctx.strokeStyle = this.dayNight === 'DAY' ? '#27ae60' : '#1e7b43';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(dec.x, dec.y);
        this.ctx.lineTo(dec.x, dec.y - dec.size * 0.5);
        this.ctx.moveTo(dec.x, dec.y);
        this.ctx.lineTo(dec.x - 4, dec.y - dec.size * 0.35);
        this.ctx.moveTo(dec.x, dec.y);
        this.ctx.lineTo(dec.x + 4, dec.y - dec.size * 0.35);
        this.ctx.stroke();
      }
    });
  }

  private subscribeSockets(): void {

    this.gameSocket.onInitialState()
      .subscribe((state: any) => {

        this.players = state.players;
        this.resources = state.resources;
        this.dayNight = state.dayNight;
        this.fire = state.fire || this.fire;
        this.enemies = state.enemies || [];

        // Inicializar contadores para todos los jugadores usando el estado del servidor
        Object.keys(state.players).forEach(playerId => {
          this.resourcesCollected[playerId] = state.players[playerId].collected || 0;
        });
      });

    this.gameSocket.onPlayersUpdated()
      .subscribe((players: any) => {

        this.players = players;

        // Actualizar contadores usando la información del servidor
        Object.keys(players).forEach(playerId => {
          this.resourcesCollected[playerId] = players[playerId].collected || 0;
        });
      });

    this.gameSocket.onResourceCreated()
      .subscribe((resource: any) => {

        this.resources.push(resource);
      });

    this.gameSocket.onResourceCollected()
      .subscribe((data: any) => {

        this.resourcesCollected[data.playerId] =
          (this.resourcesCollected[data.playerId] || 0) + 1;

        // Remover el recurso de la lista
        this.resources = this.resources.filter(r => r.id !== data.resourceId);
      });

    this.gameSocket.onDayNightChanged()
      .subscribe((state: string) => {

        this.dayNight = state;
      });

    this.gameSocket.onFireUpdated()
      .subscribe((fire: any) => {
        this.fire = fire;
      });

    this.gameSocket.onEnemiesUpdated()
      .subscribe((enemies: any) => {
        const serverEnemies = enemies || [];
        // Preserve local properties like targetId when merging server updates
        this.enemies = serverEnemies.map((se: any) => {
          const local = (this.enemies || []).find((le: any) => le.id === se.id);
          return Object.assign({}, se, { targetId: local ? local.targetId : se.targetId });
        });
      });
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboard(event: KeyboardEvent): void {

    const speed = 10;
    let newX = this.player.x;
    let newY = this.player.y;

    switch (event.key.toLowerCase()) {

      case 'arrowup':
      case 'w':
        newY -= speed;
        break;

      case 'arrowdown':
      case 's':
        newY += speed;
        break;

      case 'arrowleft':
      case 'a':
        newX -= speed;
        break;

      case 'arrowright':
      case 'd':
        newX += speed;
        break;

      default:
        return;
    }

    // Clamp player position to canvas bounds (1280x720)
    this.player.x = Math.max(0, Math.min(newX, this.canvasWidth - this.player.width));
    this.player.y = Math.max(0, Math.min(newY, this.canvasHeight - this.player.height));

    this.gameSocket.sendPlayerPosition(
      this.player.x,
      this.player.y
    );
  }

  private checkResourceCollisions(): void {

    // Usar la posición del servidor si está disponible, sino usar la local
    const playerPos = this.playerId && this.players[this.playerId]
      ? this.players[this.playerId]
      : this.player;

    for (let i = this.resources.length - 1; i >= 0; i--) {

      const resource = this.resources[i];
      const dx = playerPos.x - resource.x;
      const dy = playerPos.y - resource.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < this.collectionRadius) {

        this.gameSocket.sendResourceCollected(resource.id);
        this.resources.splice(i, 1);
      }
    }
  }

  private checkEnemyCollisions(): void {
    if (!this.players || !this.enemies) return;

    // Check collisions between any enemy and any alive player
    for (const enemy of this.enemies || []) {
      // Only check collisions with visible enemies
      if (!enemy.visible) continue;
      
      for (const [playerId, player] of Object.entries(this.players) as any) {
        if (this.deadPlayers.has(playerId)) continue;

        const px = player.x;
        const py = player.y;
        const dx = px - enemy.x;
        const dy = py - enemy.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const collisionThreshold = (enemy.radius || 12) + Math.max(this.player.width, this.player.height) * 0.6;

        if (distance < collisionThreshold) {
          this.handlePlayerCaught(enemy, playerId);
          // break to avoid double-handling the same enemy this frame
          break;
        }
      }
    }
  }

  private handlePlayerCaught(enemy: any, caughtPlayerId: string): void {
    if (!caughtPlayerId) return;

    // Mark player as dead so they disappear from rendering
    this.deadPlayers.add(caughtPlayerId);

    // If the local player was caught, trigger game over/modal as before
    if (caughtPlayerId === this.playerId) {
      this.triggerGameOver();
    }

    // Retarget the enemy to the nearest alive player
    let nearestId: string | null = null;
    let nearestDist = Infinity;

    for (const [pid, p] of Object.entries(this.players) as any) {
      if (this.deadPlayers.has(pid) || pid === caughtPlayerId) continue;
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < nearestDist) {
        nearestDist = d;
        nearestId = pid;
      }
    }

    if (nearestId) {
      enemy.targetId = nearestId;
    } else {
      delete enemy.targetId;
    }
  }

  private getNearestAlivePlayerId(enemy: any): string | null {
    if (!this.players) return null;

    let nearestId: string | null = null;
    let nearestDist = Infinity;

    for (const [playerId, player] of Object.entries(this.players) as any) {
      if (this.deadPlayers.has(playerId)) continue;
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestId = playerId;
      }
    }

    return nearestId;
  }

  private updateEnemyMovement(): void {
    if (!this.enemies || !this.players) return;

    for (const enemy of this.enemies) {
      // Only move visible enemies
      if (!enemy.visible) continue;
      
      let targetId = enemy.targetId;
      if (!targetId || this.deadPlayers.has(targetId) || !this.players[targetId]) {
        targetId = this.getNearestAlivePlayerId(enemy);
        if (targetId) {
          enemy.targetId = targetId;
        }
      }

      if (!targetId) continue;
      const target = this.players[targetId];
      if (!target) continue;

      const dx = target.x - enemy.x;
      const dy = target.y - enemy.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 1) continue;

      const speed = (enemy.speed || 1.2);
      enemy.x += (dx / dist) * speed;
      enemy.y += (dy / dist) * speed;
    }
  }

  private triggerGameOver(): void {
    if (this.gameOver) {
      return;
    }

    this.gameOver = true;
    this.scoreAtDeath = (this.playerId && this.players[this.playerId]) ? (this.players[this.playerId].score || 0) : (this.resourcesCollected[this.playerId] || 0);
    this.deathMessage = 'Un enemigo te alcanzó.';
  }

  private gameLoop(): void {
    if (this.gameOver) {
      this.render();
      return;
    }

    requestAnimationFrame(() => this.gameLoop());

    this.checkResourceCollisions();
    this.checkEnemyCollisions();
    // Move enemies locally towards their targets (if any)
    this.updateEnemyMovement();
    this.checkFireDeposit();
    this.render();
  }

  private checkFireDeposit(): void {
    if (!this.playerId) {
      return;
    }

    const playerPos = this.players[this.playerId] || this.player;
    const dx = playerPos.x - this.fire.x;
    const dy = playerPos.y - this.fire.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const atFire = distance < this.fire.radius;
    const inventory = this.resourcesCollected[this.playerId] || 0;

    if (atFire && inventory > 0 && !this.fireDepositCooldown) {
      this.fireDepositCooldown = true;
      this.gameSocket.sendDepositResources();
    }

    if (!atFire) {
      this.fireDepositCooldown = false;
    }
  }

  leaveGame(): void {
    const score = (this.playerId && this.players && this.players[this.playerId] && this.players[this.playerId].score) || 0;
    this.gameSocket.submitResult(score)
      .catch(err => console.warn('Failed to submit result', err))
      .finally(() => {
        this.gameSocket.disconnect();
        this.returnToMenu.emit();
      });
  }

  private render(): void {

    const canvas = this.canvasRef.nativeElement;

    // Fondo plano: Verde menta/turquesa claro de día, azul pizarra profundo de noche
    if (this.dayNight === 'DAY') {
      this.ctx.fillStyle = '#a2e8dd';
    } else {
      this.ctx.fillStyle = '#1c2d37';
    }

    this.ctx.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    // Dibujar elementos decorativos del fondo
    this.drawDecorations();

    /*
    |--------------------------------------------------------------------------
    | RECURSOS (Troncos planos con hojas verdes)
    |--------------------------------------------------------------------------
    */
    this.resources.forEach(resource => {
      const rx = resource.x;
      const ry = resource.y;

      // Tronco plano
      this.ctx.fillStyle = '#a1887f';
      this.ctx.fillRect(rx - 4, ry + 1, 8, 7);

      // Copa de hojas (3 círculos planos superpuestos)
      this.ctx.beginPath();
      this.ctx.arc(rx, ry - 3, 7, 0, Math.PI * 2);
      this.ctx.fillStyle = '#2ecc71';
      this.ctx.fill();

      this.ctx.beginPath();
      this.ctx.arc(rx - 4, ry, 5, 0, Math.PI * 2);
      this.ctx.fillStyle = '#27ae60';
      this.ctx.fill();

      this.ctx.beginPath();
      this.ctx.arc(rx + 4, ry, 5, 0, Math.PI * 2);
      this.ctx.fillStyle = '#2ecc71';
      this.ctx.fill();
    });

    this.drawFire();

    this.drawEnemies();

    /*
    |--------------------------------------------------------------------------
    | JUGADORES (Estilo plano con ojos expresivos)
    |--------------------------------------------------------------------------
    */
    for (const [playerId, player] of Object.entries(this.players) as any) {
      if (this.deadPlayers.has(playerId)) continue; // hide players caught by enemies

      const isMe = playerId === this.playerId;
      const px = player.x;
      const py = player.y;
      const pw = this.player.width;
      const ph = this.player.height;

      // El jugador principal es "aquamarine", los otros son "coral" plano
      this.ctx.fillStyle = isMe ? '#7fffd4' : '#ff7675';
      this.ctx.strokeStyle = '#23323c';
      this.ctx.lineWidth = 2.5;

      this.ctx.beginPath();
      if (this.ctx.roundRect) {
        this.ctx.roundRect(px, py, pw, ph, 4);
      } else {
        this.ctx.rect(px, py, pw, ph);
      }
      this.ctx.fill();
      this.ctx.stroke();

      // Ojos planos
      this.ctx.fillStyle = '#ffffff';
      this.ctx.beginPath();
      this.ctx.arc(px + pw * 0.3, py + ph * 0.4, 2.5, 0, Math.PI * 2);
      this.ctx.arc(px + pw * 0.7, py + ph * 0.4, 2.5, 0, Math.PI * 2);
      this.ctx.fill();

      // Pupilas
      this.ctx.fillStyle = '#000000';
      this.ctx.beginPath();
      this.ctx.arc(px + pw * 0.3, py + ph * 0.4, 1.0, 0, Math.PI * 2);
      this.ctx.arc(px + pw * 0.7, py + ph * 0.4, 1.0, 0, Math.PI * 2);
      this.ctx.fill();

      // Mostrar nombre de usuario (si existe) en lugar del id
      const displayName = player.username || (playerId || '').substring(0, 6);
      this.ctx.fillStyle = this.dayNight === 'DAY' ? '#1c2d37' : '#ffffff';
      this.ctx.font = 'bold 11px Arial';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(displayName, px + pw / 2, py - 8);

      // Mostrar contador de recursos
      const count = this.resourcesCollected[playerId] || 0;
      this.ctx.font = '9px Arial';
      this.ctx.fillText(
        `📦 ${count}`,
        px + pw / 2,
        py + ph + 12
      );
    }

    /*
    |--------------------------------------------------------------------------
    | INFORMACIÓN DEL JUGADOR ACTUAL (ESQUINA SUPERIOR)
    |--------------------------------------------------------------------------
    */
    if (this.playerId) {
      const myPlayer = this.players && this.players[this.playerId];
      const myName = myPlayer && myPlayer.username ? myPlayer.username : (this.playerId || '').substring(0, 8);
      this.ctx.textAlign = 'left';
      this.ctx.fillStyle = this.dayNight === 'DAY' ? '#1c2d37' : '#7fffd4';
      this.ctx.font = 'bold 13px Arial';
      this.ctx.fillText(`Jugador: ${myName}`, 15, 25);

      const myCount = this.resourcesCollected[this.playerId] || 0;
      this.ctx.fillText(`Madera: ${myCount}`, 15, 43);
    }

    this.drawScoreboard();
  }

  private drawScoreboard(): void {
    const canvas = this.canvasRef.nativeElement;
    const padding = 10;
    const boxWidth = 160;
    const playersArray = Object.values(this.players || {});
    const rowHeight = 20;
    const boxHeight = Math.max(40, playersArray.length * rowHeight + 30);
    const x = canvas.width - boxWidth - padding;
    const y = padding;

    // Caja de puntuación plana estilo UI moderna
    this.ctx.fillStyle = 'rgba(35, 50, 60, 0.85)';
    this.ctx.fillRect(x, y, boxWidth, boxHeight);
    this.ctx.strokeStyle = '#2e414e';
    this.ctx.lineWidth = 1.5;
    this.ctx.strokeRect(x, y, boxWidth, boxHeight);

    this.ctx.fillStyle = '#7fffd4';
    this.ctx.font = 'bold 12px Arial';
    this.ctx.textAlign = 'left';
    this.ctx.fillText('Tabla de Puntuación', x + 10, y + 18);

    this.ctx.fillStyle = '#e2e8f0';
    this.ctx.font = '11px Arial';
    playersArray.forEach((p: any, i: number) => {
      const display = p && p.username ? p.username : ((p && p.id) ? (p.id || '').substring(0, 6) : '---');
      const text = `${display}: ${p.score || 0} pts`;
      this.ctx.fillText(text, x + 10, y + 36 + i * rowHeight);
    });
  }

  private drawFire(): void {
    const maxIntensity = this.fire.maxIntensity || 100;
    const fraction = Math.max(0, Math.min(1, (this.fire.intensity || 0) / maxIntensity));
    const visibleRadius = Math.max(8, (this.fire.radius || 70) * fraction);

    if ((this.fire.intensity || 0) <= 0) {
      // Dibujar cenizas (tocón apagado plano)
      this.ctx.beginPath();
      this.ctx.fillStyle = '#2f3640';
      this.ctx.arc(this.fire.x, this.fire.y, 22, 0, Math.PI * 2);
      this.ctx.fill();

      this.ctx.beginPath();
      this.ctx.fillStyle = '#1e272e';
      this.ctx.arc(this.fire.x, this.fire.y, 10, 0, Math.PI * 2);
      this.ctx.fill();
      return;
    }

    // Halo plano exterior (baja opacidad)
    this.ctx.beginPath();
    this.ctx.arc(this.fire.x, this.fire.y, visibleRadius, 0, Math.PI * 2);
    this.ctx.fillStyle = `rgba(255, 159, 67, ${0.15 * fraction})`;
    this.ctx.fill();

    // Halo plano intermedio (mediana opacidad)
    this.ctx.beginPath();
    this.ctx.arc(this.fire.x, this.fire.y, visibleRadius * 0.6, 0, Math.PI * 2);
    this.ctx.fillStyle = `rgba(255, 94, 87, ${0.35 * fraction})`;
    this.ctx.fill();

    // Troncos de madera planos cruzados
    this.ctx.fillStyle = '#8d6e63';
    this.ctx.fillRect(this.fire.x - 18, this.fire.y - 3, 36, 6);
    this.ctx.fillRect(this.fire.x - 3, this.fire.y - 18, 6, 36);

    // Núcleo plano (color amarillo sólido)
    this.ctx.beginPath();
    this.ctx.arc(this.fire.x, this.fire.y, Math.max(6, 14 * fraction), 0, Math.PI * 2);
    this.ctx.fillStyle = '#ffdd59';
    this.ctx.fill();
  }

  private drawEnemies(): void {
    if (!this.enemies || this.enemies.length === 0) return;

    this.enemies.forEach((e: any) => {
      // Only render visible enemies (visible property from server)
      if (!e.visible) return;
      
      const ex = e.x;
      const ey = e.y;
      const r = 12;

      // Cuerpo plano morado oscuro
      this.ctx.beginPath();
      this.ctx.fillStyle = '#5f27cd';
      this.ctx.arc(ex, ey, r, 0, Math.PI * 2);
      this.ctx.fill();

      this.ctx.lineWidth = 2;
      this.ctx.strokeStyle = '#1e272e';
      this.ctx.stroke();

      // Ojos enojados (líneas diagonales de color coral/rojo plano)
      this.ctx.strokeStyle = '#ff7675';
      this.ctx.lineWidth = 2.5;

      // Ojo izquierdo
      this.ctx.beginPath();
      this.ctx.moveTo(ex - 6, ey - 3);
      this.ctx.lineTo(ex - 2, ey + 1);
      this.ctx.stroke();

      // Ojo derecho
      this.ctx.beginPath();
      this.ctx.moveTo(ex + 6, ey - 3);
      this.ctx.lineTo(ex + 2, ey + 1);
      this.ctx.stroke();
    });
  }
}