import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { Shell } from './app/shell';

void bootstrapApplication(Shell, appConfig).catch(() => console.error('Vault could not start.'));
