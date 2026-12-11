import { Routes } from '@angular/router';
import { authGuard } from './admin/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./blog/blog.component').then((m) => m.BlogComponent)
  },
  {
    path: 'admin/login',
    loadComponent: () => import('./admin/login.component').then((m) => m.LoginComponent)
  },
  {
    path: 'admin',
    canActivate: [authGuard],
    loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent)
  },
  {
    path: 'version',
    loadComponent: () => import('./version/version.component').then((m) => m.VersionComponent)
  },
  {
    path: ':slug',
    loadComponent: () => import('./blog/blog-post.component').then((m) => m.BlogPostComponent)
  },
  { path: '**', redirectTo: '' }
];
