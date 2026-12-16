import { BlogEnvironment } from './environment.types';

export const environment: BlogEnvironment = {
  production: false,
  /** Local sample posts + demo admin (no API / Cognito required). */
  useDemoData: true,
  siteName: 'Demo Blog',
  siteHomeUrl: '',
  siteHomeLabel: '',
  appBasePath: '/blog',
  /** column = trip photo diary; inline = classic article */
  imageLayout: 'column',
  /** Index shelves. A new name typed in admin is kept once a post uses it. */
  categories: ['Daily', 'Notes'],
  blogApiUrl: 'https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com/prod',
  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_XXXXXXXXX',
    clientId: 'YOUR_COGNITO_APP_CLIENT_ID',
    domain: 'YOUR_PREFIX.auth.us-east-1.amazoncognito.com',
    redirectUri: 'http://localhost:4200/blog/admin',
    logoutUri: 'http://localhost:4200/blog/',
    allowedEmails: ['author@example.com']
  }
};
