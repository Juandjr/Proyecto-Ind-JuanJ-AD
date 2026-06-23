import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GameCanvasComponent } from './components/game-canvas/game-canvas.component';
import { StartScreenComponent } from './components/start-screen/start-screen.component';
import { AuthLoginComponent } from './components/auth-login/auth-login.component';
import { AuthRegisterComponent } from './components/auth-register/auth-register.component';
import { ScoreboardComponent } from './components/scoreboard/scoreboard.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, GameCanvasComponent, StartScreenComponent, AuthLoginComponent, AuthRegisterComponent, ScoreboardComponent],
  template: `
    <div class="app-shell">
      <main class="app-main">
        <div *ngIf="!isAuthenticated(); else authArea">
          <div class="auth-container-wrapper">
            <app-auth-login *ngIf="authMode() === 'login'" (loggedIn)="onLoggedIn()" (toggleRegister)="authMode.set('register')"></app-auth-login>
            <app-auth-register *ngIf="authMode() === 'register'" (registered)="authMode.set('login')" (toggleLogin)="authMode.set('login')"></app-auth-register>
          </div>
        </div>
        <ng-template #authArea>
          <div *ngIf="scoreboardVisible(); else afterAuth">
            <app-scoreboard (close)="scoreboardVisible.set(false)"></app-scoreboard>
          </div>
          <ng-template #afterAuth>
            <div *ngIf="gameStarted(); else startTpl">
              <app-game-canvas (returnToMenu)="onReturnToMenu()"></app-game-canvas>
            </div>
          </ng-template>
        </ng-template>
        <ng-template #startTpl>
          <app-start-screen (startGame)="onStartGame()" (viewLeaderboard)="showScoreboard()" (logout)="logout()"></app-start-screen>
        </ng-template>
      </main>
    </div>
  `
})
export class AppComponent {
  gameStarted = signal(false);
  authMode = signal<'login' | 'register'>('login');
  scoreboardVisible = signal(false);

  isAuthenticated() {
    return !!localStorage.getItem('jwt');
  }

  onStartGame(): void {
    this.gameStarted.set(true);
  }

  onLoggedIn(): void {
    // Cuando el usuario inicia sesión, la plantilla evalúa isAuthenticated() automáticamente
  }

  logout(): void {
    localStorage.removeItem('jwt');
    this.gameStarted.set(false);
    this.scoreboardVisible.set(false);
    this.authMode.set('login');
  }

  getUsername(): string {
    try {
      const token = localStorage.getItem('jwt');
      if (!token) return '';
      // decode payload (naive)
      const parts = token.split('.');
      if (parts.length < 2) return '';
      const payload = JSON.parse(atob(parts[1]));
      return payload.username || '';
    } catch {
      return '';
    }
  }

  showScoreboard(): void {
    this.scoreboardVisible.set(true);
  }

  goToStart(): void {
    this.scoreboardVisible.set(false);
    this.gameStarted.set(false);
  }

  onReturnToMenu(): void {
    this.gameStarted.set(false);
  }
}