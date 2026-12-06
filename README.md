# React + TypeScript + Vite

## Sign-in and admin setup

Customers can sign in with Google or request a one-time code by email. Verifying
an email code creates the account on first sign-in. Email codes expire after 10
minutes, are single-use, and are rate-limited. Admin sign-in is a separate
email/password form at `/admin/login`, with no link from the customer site.
Only existing database users with the `admin` role and a CLI-configured password
can access admin APIs. Logging out revokes existing sessions for the account.

1. Copy `.env.example` to `.env` and keep your existing `DATABASE_URL`.
2. In Google Cloud Console, create a Web OAuth client. Add
   `http://localhost:3000/api/auth/google/callback` as an authorized redirect URI.
   Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
3. Set `SMTP_USER` and `SMTP_PASS` in `.env` (for example, your Gmail and Google App Password) for sending OTP emails.
4. Generate a private session key with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   and set the output as `SESSION_SECRET`.
5. Configure a dedicated Cloudflare R2 bucket and the server-side `R2_*`
   settings described below.
6. Apply the database migrations with `npm run db:migrate`.
7. Set a password on the existing admin account using `npm run admin:set-password`.
   The command verifies that the email belongs to a user already marked `admin`
   and does not echo the password.
8. Restart the app.

For a hosted deployment, add the same server-side settings to the hosting
provider, and register `https://<your-domain>/api/auth/google/callback` as an
authorized Google redirect URI. Set `GOOGLE_REDIRECT_URI` in the hosting
provider to that exact URL so Google sign-in uses the same callback regardless
of proxy or internal host settings. The URL must match an authorized redirect
URI in Google Cloud exactly. Never expose these settings as `VITE_*` values.

Product images can be selected from the device in the admin product editor.
JPEG, PNG, WebP, and GIF files up to 5 MB are validated and uploaded to the
configured Cloudflare R2 bucket. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `R2_PUBLIC_URL` in the server
environment; keep the credentials private and never expose them as `VITE_*`
variables. `R2_PUBLIC_URL` must be the public base URL for product images.

Customer inspiration images and custom-gallery images use private R2 objects
and are served through application routes. `PRODUCT_IMAGE_UPLOAD_DIR` (default
`uploads/products`) is only used by the legacy local-image route; keep that
directory persistent if existing product records still reference local image
URLs. Unattached request and gallery uploads are cleaned up during normal
abandonment and database failures, but unexpected client/network failures can
still leave orphaned objects; no scheduled orphan sweeper is configured.

## Testing

- `npm test` runs API unit tests and React component tests.
- `npm run test:coverage` reports coverage for password handling and product
  add-on pricing/selection logic, with minimum thresholds enforced.
- `npm run test:integration` applies migrations and runs checkout, order, and
  admin API tests, including session-token revocation, against a dedicated
  local MySQL database. Create the disposable `crochic_qa_test` database first,
  then run:

  ```sh
  CROCHIC_TEST_DATABASE_URL='mysql://<test-user>:<password>@127.0.0.1:3307/crochic_qa_test' npm run test:integration
  ```

  The runner rejects non-MySQL, non-loopback, and differently named databases.
  The tests use unique fixture rows and clean up only those rows.
- `npm run test:migrations` verifies a clean migration chain and an upgrade from
  historical migration `0006` using temporary schemas derived from the isolated
  test database URL. The test account must be able to create and drop databases;
  the script removes its temporary schemas when it finishes.
- `npm run test:e2e` applies migrations, starts a local Vite/API instance, seeds
  temporary test products and an admin account, and runs Playwright customer
  checkout, admin authentication/module, collection CRUD, and responsive-layout
  checks. It requires the same isolated database URL:

  ```sh
  CROCHIC_TEST_DATABASE_URL='mysql://<test-user>:<password>@127.0.0.1:3307/crochic_qa_test' npm run test:e2e
  ```

  Install Chromium once with `npx playwright install chromium`. The app server
  is launched on `127.0.0.1:9998` with the test database explicitly selected;
  E2E fixtures are removed after each test. Never use production credentials or
  data for automated tests.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.node.json", "./tsconfig.app.json"],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from "eslint-plugin-react-x";
import reactDom from "eslint-plugin-react-dom";

export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs["recommended-typescript"],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.node.json", "./tsconfig.app.json"],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```
