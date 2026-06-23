import { Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-auth-register',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './auth-register.component.html',
  styleUrls: ['./auth-register.component.css']
})
export class AuthRegisterComponent {
  @Output() registered = new EventEmitter<void>();
  @Output() toggleLogin = new EventEmitter<void>();

  username = '';
  password = '';
  email = '';
  passwordConfirm = '';
  message = '';
  messageType: 'success' | 'error' = 'error';

  async doRegister() {
    if (!this.username || !this.password || !this.email || !this.passwordConfirm) {
      this.showAlert('Por favor, llena todos los campos obligatorios.', 'error');
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.showAlert('Las contraseñas no coinciden.', 'error');
      return;
    }

    try {
      const apiUrl = (window as any).__env?.API_URL || 'http://localhost:3000';
      const res = await fetch(`${apiUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: this.username, email: this.email, password: this.password, passwordConfirm: this.passwordConfirm })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Register failed');

      this.showAlert('Registrado correctamente. Ahora inicia sesión.', 'success');
      setTimeout(() => this.registered.emit(), 1200);
    } catch (err: any) {
      this.showAlert('Error en registro: ' + (err && err.message ? err.message : String(err)), 'error');
    }
  }

  onLoginClick() {
    this.toggleLogin.emit();
  }

  showAlert(message: string, type: 'success' | 'error' = 'error') {
    this.message = message;
    this.messageType = type;
  }

  closeMessage() {
    this.message = '';
  }
}