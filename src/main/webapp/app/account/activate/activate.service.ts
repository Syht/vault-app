import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApplicationConfigService } from 'app/core/config/application-config.service';

@Injectable({ providedIn: 'root' })
export class ActivateService {
  private http = inject(HttpClient);
  private config = inject(ApplicationConfigService);
  activate(email: string, code: string, newPassword: string): Observable<unknown> {
    return this.http.post<unknown>(this.config.getEndpointFor('api/activate'), { email, code, newPassword });
  }
  resend(email: string): Observable<unknown> {
    return this.http.post<unknown>(this.config.getEndpointFor('api/activate/resend'), { email });
  }
}
