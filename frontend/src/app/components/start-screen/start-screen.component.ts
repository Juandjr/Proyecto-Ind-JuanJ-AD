import { Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-start-screen',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './start-screen.component.html',
  styleUrl: './start-screen.component.css'
})
export class StartScreenComponent {
  @Output() startGame = new EventEmitter<void>();
  @Output() viewLeaderboard = new EventEmitter<void>();
  @Output() logout = new EventEmitter<void>();

  onStartGame(): void {
    this.startGame.emit();
  }

  onViewLeaderboard(): void {
    this.viewLeaderboard.emit();
  }

  onLogout(): void {
    this.logout.emit();
  }
}
