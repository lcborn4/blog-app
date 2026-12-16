export type ImageLayout = 'column' | 'inline';

export interface BlogEnvironment {
  production: boolean;
  useDemoData: boolean;
  siteName: string;
  siteHomeUrl: string;
  siteHomeLabel: string;
  appBasePath: string;
  imageLayout: ImageLayout;
  /**
   * Shelves shown on the index even before a post uses them.
   * Authors can also type a new name in admin; that name joins this list.
   */
  categories?: string[];
  blogApiUrl: string;
  cognito: {
    region: string;
    userPoolId: string;
    clientId: string;
    domain: string;
    redirectUri: string;
    logoutUri: string;
    allowedEmails: string[];
  };
}
