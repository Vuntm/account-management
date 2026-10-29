import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  zip: { name: 'account-vault' },
  manifest: {
    name: 'Account Vault',
    description: 'Shared team password vault with autofill and login history',
    permissions: ['storage', 'tabs', 'clipboardWrite'],
    // Content script runs on every site for autofill, and the API server URL is user-configurable.
    host_permissions: ['<all_urls>'],
  },
});
