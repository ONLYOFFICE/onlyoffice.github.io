/**
 *
 * (c) Copyright Ascensio System SIA 2026
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

import { isDesktopScheme } from '@utils';

/**
 * Desktop Editors return to the published oauth.html, registered as the
 * connected app's callback: the plugin's own copy is on onlyoffice://plugin,
 * an address the connected app would need for every user's folder.
 */
const PUBLISHED_REDIRECT_URI = 'https://onlyoffice.github.io/sdkjs-plugins/content/salesforce/oauth.html';

const REDIRECT_URI: string = import.meta.env.VITE_REDIRECT_URI
  ?? (isDesktopScheme ? PUBLISHED_REDIRECT_URI : new URL('../oauth.html', import.meta.url).href);

/** The origin oauth.html answers from. */
export const REDIRECT_ORIGIN = new URL(REDIRECT_URI).origin;

const SALESFORCE_URLS = {
  production: 'https://login.salesforce.com',
  sandbox: 'https://test.salesforce.com',
};

export function openSalesforceAuth(clientId: string, state: string, environment: 'production' | 'sandbox' = 'production'): Window | null {
  const baseUrl = SALESFORCE_URLS[environment];

  const params = new URLSearchParams({
    response_type: 'token',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    state,
  });

  const url = `${baseUrl}/services/oauth2/authorize?${params.toString()}`;
  return window.open(url, 'salesforce_auth', 'width=500,height=700');
}
