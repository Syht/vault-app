import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router, Routes } from '@angular/router';
import { App } from './app';
import { Dashboard } from './dashboard';
import type { WorkDetail, WorkDetailOrigin } from './catalog/work-detail';
import type { Catalog } from './catalog/catalog';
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
const loadCatalog = () => import('./catalog/catalog').then((module) => module.Catalog);
const canLeaveCatalogDraft: CanDeactivateFn<Catalog> = (catalog) => catalog.canLeaveDraft();
function detailRoute(path: string, origin: WorkDetailOrigin) {
  return {
    path,
    loadComponent: () => import('./catalog/work-detail').then((module) => module.WorkDetail),
    data: { origin },
    canActivate: [hasProfile],
    canDeactivate: [(page: WorkDetail) => page.canLeaveTracking()],
  };
}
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
    loadComponent: loadCatalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  { path: 'collections/:collectionId', loadComponent: loadCatalog, canActivate: [hasProfile] },
  detailRoute('collections/:collectionId/:id', 'collection'),
  { path: 'library', loadComponent: loadCatalog, canActivate: [hasProfile] },
  {
    path: 'library/new',
    loadComponent: loadCatalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'library/:id/edit',
    loadComponent: loadCatalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  detailRoute('library/:id', 'library'),
  { path: 'catalog', loadComponent: loadCatalog, canActivate: [hasProfile] },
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
    loadComponent: loadCatalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  {
    path: 'catalog/:id/edit',
    loadComponent: loadCatalog,
    canActivate: [hasProfile],
    canDeactivate: [canLeaveCatalogDraft],
  },
  detailRoute('catalog/:id', 'catalog'),
  { path: '**', redirectTo: 'profiles' },
];
