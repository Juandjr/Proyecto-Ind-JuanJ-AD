import { ChangeDetectorRef, Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-scoreboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './scoreboard.component.html',
  styleUrls: ['./scoreboard.component.css']
})
export class ScoreboardComponent implements OnInit {
  @Output() close = new EventEmitter<void>();

  entries: any[] = [];
  loading = true;
  errorMessage: string | null = null;

  constructor(private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.load();
  }

  async load() {
    this.loading = true;
    this.errorMessage = null;
    this.entries = [];

    try {
      const apiUrl = (window as any).__env?.API_URL || 'http://localhost:3000';
      const token = localStorage.getItem('jwt');
      const res = await fetch(`${apiUrl}/api/scoreboard`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : ''
        }
      });
      const data = await res.json();

      if (!res.ok) {
        const message = data?.error || 'Failed to load scoreboard';
        throw new Error(message);
      }

      this.entries = Array.isArray(data) ? data.slice(0, 10) : [];
    } catch (err: any) {
      this.errorMessage = err?.message || 'Error cargando los resultados';
      console.error('Scoreboard load failed:', err);
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  back(): void {
    this.close.emit();
  }
}
