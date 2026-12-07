import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { ApplicationConfigService } from 'app/core/config/application-config.service';

@Injectable({ providedIn: 'root' })
export class PasswordResetFinishService {
  private http = inject(HttpClient);
  private applicationConfigService = inject(ApplicationConfigService);

  save(email: string, code: string, newPassword: string): Observable<unknown> {
    return this.http.post(this.applicationConfigService.getEndpointFor('api/account/reset-password/finish'), { email, code, newPassword });
  }
}
