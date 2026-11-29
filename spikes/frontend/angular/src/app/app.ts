import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from './config';

interface PingResponse {
  status: string;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly http = inject(HttpClient);

  protected readonly apiUrl = API_URL;
  protected readonly status = signal('loading...');

  constructor() {
    this.http.get<PingResponse>(`${API_URL}/ping`).subscribe({
      next: (res) => this.status.set(res.status),
      error: (err) => this.status.set(`error: ${err.message}`),
    });
  }
}
