import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router, Routes } from '@angular/router';
import { App } from './app';
import { Dashboard } from './dashboard';
import { Catalog } from './catalog/catalog';
import { NativeClient } from './native/native-client';
export const initialDestination: CanActivateFn = async () => {
  const native = inject(NativeClient);
  const router = inject(Router);
  if (!native.available) return router.parseUrl('/profiles');
  try {
    let state = await native.getProfileState();
    if (!state.active && state.profiles.length === 1) {
      state = await native.selectProfile(state.profiles[0].id, null);
    }
    return router.parseUrl(state.active ? '/dashboard' : '/profiles');
  } catch {
    return router.parseUrl('/profiles');
  }
};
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
const canLeaveCatalogDraft: CanDeactivateFn<Catalog> = (catalog) => catalog.canLeaveDraft();
function enrichmentRoute(path: string) {
  return {
    path: path + '/enrich',
    loadComponent: () =>
      import('./catalog/work-enrichment').then((module) => module.WorkEnrichment),
    canActivate: [hasProfile],
    canDeactivate: [(page: import('./catalog/work-enrichment').WorkEnrichment) => page.canLeave()],
  };
}
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: App, canActivate: [initialDestination] },
  { path: 'profiles', component: App },
  { path: 'dashboard', component: Dashboard, canActivate: [hasProfile] },
  enrichmentRoute('collections/:collectionId/:id'),
  enrichmentRoute('library/:id'),
  enrichmentRoute('catalog/:id'),
  {
    path: 'collections',
    loadComponent: () => import('./catalog/collections').then((module) => module.Collections),
    canActivate: [hasProfile],
  },
  {
    path: 'collections/:collectionId/:id/edit',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  { path: 'collections/:collectionId', component: Catalog, canActivate: [hasProfile] },
  {
    path: 'collections/:collectionId/:id',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [(catalog: Catalog) => catalog.canLeaveTracking()],
  },
  { path: 'library', component: Catalog, canActivate: [hasProfile] },
  {
    path: 'library/new',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'library/:id/edit',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'library/:id',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [(catalog: Catalog) => catalog.canLeaveTracking()],
  },
  { path: 'catalog', component: Catalog, canActivate: [hasProfile] },
  {
    path: 'catalog/import',
    loadComponent: () => import('./catalog/catalog-import').then((module) => module.CatalogImport),
    canActivate: [hasProfile],
    canDeactivate: [(page: import('./catalog/catalog-import').CatalogImport) => page.canLeave()],
  },
  {
    path: 'catalog/sagas',
    loadComponent: () => import('./catalog/sagas').then((module) => module.Sagas),
    canActivate: [hasProfile],
  },
  {
    path: 'catalog/sagas/:id',
    loadComponent: () => import('./catalog/sagas').then((module) => module.Sagas),
    canActivate: [hasProfile],
  },
  {
    path: 'catalog/new',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'catalog/:id/edit',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'catalog/:id',
    component: Catalog,
    canActivate: [hasProfile],
    canDeactivate: [(catalog: Catalog) => catalog.canLeaveTracking()],
  },
  { path: '**', redirectTo: 'profiles' },
];
