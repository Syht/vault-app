import { Routes } from '@angular/router';

import { Authority } from 'app/config/authority.constants';

import { UserRouteAccessService } from 'app/core/auth/user-route-access.service';
import { errorRoute } from './layouts/error/error.route';

const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./home/home.component'),
    title: 'Home · Vault',
  },
  {
    path: '',
    loadComponent: () => import('./layouts/navbar/navbar.component'),
    outlet: 'navbar',
  },
  {
    path: 'library',
    canActivate: [UserRouteAccessService],
    loadComponent: () => import('./library/library.component'),
    title: 'My library · Vault',
  },
  {
    path: 'catalog',
    canActivate: [UserRouteAccessService],
    loadComponent: () => import('./catalog/catalog.component'),
    title: 'Catalog · Vault',
  },
  {
    path: 'catalog/new',
    canActivate: [UserRouteAccessService],
    loadComponent: () => import('./catalog/catalog-work-form.component'),
    title: 'Add a work · Vault',
  },
  {
    path: 'catalog/:mediaId/edit',
    canActivate: [UserRouteAccessService],
    loadComponent: () => import('./catalog/catalog-work-form.component'),
    title: 'Edit shared details · Vault',
  },
  {
    path: 'catalog/:mediaId',
    canActivate: [UserRouteAccessService],
    loadComponent: () => import('./catalog/catalog-detail.component'),
    title: 'Work details · Vault',
  },
  {
    path: 'admin',
    data: {
      authorities: [Authority.ADMIN],
    },
    canActivate: [UserRouteAccessService],
    loadChildren: () => import('./admin/admin.routes'),
  },
  {
    path: 'account',
    loadChildren: () => import('./account/account.route'),
  },
  {
    path: 'login',
    loadComponent: () => import('./login/login.component'),
    title: 'login.title',
  },
  {
    path: '',
    loadChildren: () => import(`./entities/entity.routes`),
  },
  ...errorRoute,
];

export default routes;
