import { CSP_NONCE, mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { Shell } from './app/shell';

const styleNonce = document.querySelector<HTMLStyleElement>('style#tauri-style-nonce')?.nonce;
const config = styleNonce
  ? mergeApplicationConfig(appConfig, { providers: [{ provide: CSP_NONCE, useValue: styleNonce }] })
  : appConfig;

void bootstrapApplication(Shell, config).catch(() => console.error('Vault could not start.'));
