import { Injectable } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AppVersion, IpcError } from './generated/contracts';

type CommandResponses = {
  get_app_version: AppVersion;
};

function invokeCommand<Name extends keyof CommandResponses>(
  name: Name,
): Promise<CommandResponses[Name]> {
  return invoke<CommandResponses[Name]>(name);
}

@Injectable({ providedIn: 'root' })
export class NativeClient {
  get available(): boolean {
    return isTauri();
  }

  async getAppVersion(): Promise<AppVersion> {
    try {
      return await invokeCommand('get_app_version');
    } catch {
      throw { code: 'internal' } satisfies IpcError;
    }
  }
}
