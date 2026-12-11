import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { App } from './app';
import { Catalog } from './catalog/catalog';
import { NativeClient } from './native/native-client';
const hasProfile: CanActivateFn = async () => {
  const native = inject(NativeClient);
  const router = inject(Router);
  if (!native.available) return router.parseUrl('/profiles');
  try {
    const state = await native.getProfileState();
    return state.active ? true : router.parseUrl('/profiles');
  } catch {
    return router.parseUrl('/profiles');
  }
};
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'profiles' },
  { path: 'profiles', component: App },
  { path: 'catalog', component: Catalog, canActivate: [hasProfile] },
  { path: 'catalog/new', component: Catalog, canActivate: [hasProfile] },
  { path: 'catalog/:id/edit', component: Catalog, canActivate: [hasProfile] },
  { path: 'catalog/:id', component: Catalog, canActivate: [hasProfile] },
  { path: '**', redirectTo: 'profiles' },
];
