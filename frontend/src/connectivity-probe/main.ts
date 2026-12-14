import { bootstrapApplication } from '@angular/platform-browser';
import { ConnectivityProbe } from './probe';

void bootstrapApplication(ConnectivityProbe).catch(() =>
  console.error('Vault could not start the connectivity probe.'),
);
