import { Injectable } from '@angular/core';
import { Socket, io } from 'socket.io-client';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class GameSocketService {

  private socket!: Socket;

  connect(): void {
    const token = localStorage.getItem('jwt');
    const url = (window as any).__env?.API_URL || 'http://localhost:3000';
    this.socket = io(url, { auth: { token } });
  }

  getSocketId(): string {
    return this.socket.id || '';
  }

  sendPlayerPosition(x: number, y: number): void {

    this.socket.emit('playerMove', { x, y });
  }

  sendResourceCollected(resourceId: any): void {

    this.socket.emit('resourceCollected', { resourceId });
  }

  sendDepositResources(): void {

    this.socket.emit('depositResources');
  }

  onPlayersUpdated(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('playersUpdated', players => {
        observer.next(players);
      });

    });
  }

  onResourceCreated(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('resourceCreated', resource => {
        observer.next(resource);
      });

    });
  }

  onResourceCollected(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('resourceCollected', data => {
        observer.next(data);
      });

    });
  }

  onDayNightChanged(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('dayNightChanged', state => {
        observer.next(state);
      });

    });
  }

  onFireUpdated(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('fireUpdated', fire => {
        observer.next(fire);
      });

    });
  }

  onEnemiesUpdated(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('enemiesUpdated', enemies => {
        observer.next(enemies);
      });

    });
  }

  onInitialState(): Observable<any> {

    return new Observable(observer => {

      this.socket.on('initialWorldState', state => {
        observer.next(state);
      });

    });
  }

  submitResult(score: number): Promise<any> {
    const token = localStorage.getItem('jwt');
    const url = (window as any).__env?.API_URL || 'http://localhost:3000';
    return fetch(`${url}/api/scoreboard`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': token ? `Bearer ${token}` : ''
      },
      body: JSON.stringify({ score })
    }).then(res => {
      if (!res.ok) return res.json().then(err => { throw new Error(err && err.error ? err.error : 'Failed to submit result'); });
      return res.json();
    });
  }

  disconnect(): void {
    if (this.socket) {
      try { this.socket.disconnect(); } catch (e) { /* ignore */ }
    }
  }
}