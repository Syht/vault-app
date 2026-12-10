import { bootstrapApplication } from '@angular/platform-browser';
import { PrototypeComponent } from './prototype.component';

void bootstrapApplication(PrototypeComponent).catch(() => {
  document.body.textContent = 'Vault Prototype could not start.';
});
