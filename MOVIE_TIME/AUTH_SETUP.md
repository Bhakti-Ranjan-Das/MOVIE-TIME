# Set up real MOVIE TIME login

The VS Code edition offers two verified sign-in methods: Google and SMS mobile number. Neither is a fake sign-in. The website remains usable in **guest mode** until you connect your own providers. Google and SMS are separate sign-in methods; signing in by a different method creates a separate SQLite library. Account linking is not implemented.

## Step 1 — Create the local environment file

In the MOVIE_TIME project folder, open PowerShell in VS Code and run:

```powershell
Copy-Item .env.example .env
```

Open the new `.env` file in VS Code. Do not send your real credentials to anyone, commit them to Git, or include them in ZIP exports. The old database remains unchanged.

## Step 2 — Google sign-in (recommended for localhost)

1. Open https://console.cloud.google.com/ and create/select your own project.
2. Configure Google Auth Platform branding, audience and test users as needed.
3. In Google Auth Platform → Clients, create an OAuth client of type **Web application**.
4. Add authorized JavaScript origins:
   - `http://localhost`
   - `http://localhost:3000`
   - If you use another port, authorize that exact origin too.
5. Copy the generated Web client ID into your `.env` file:

   ```text
   GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
   ```

   The ID is public configuration, not the OAuth client secret. No Google client secret is needed for this implementation.
6. Stop and restart the local server. In the browser, open **http://localhost:3000**, click **Log in**, and choose the official Google sign-in button.

Official documentation: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid

## Step 3 — Mobile number OTP (optional)

1. Create a Twilio account at https://console.twilio.com/ and configure a Verify service for SMS. Verify your sender/region settings, trial restrictions and India SMS availability. Real SMS may cost money.
2. Copy the Account SID, Auth Token and Verify Service SID into your local `.env` file. The authentication token is a secret. Keep it server-side only.
3. Restart the server and click **Log in**.
4. Select India's +91 country code or enter an international number, consent to the SMS, click **Send verification code**, then type the real code received on your phone. No default OTP exists.

Official documentation:
- https://www.twilio.com/docs/verify/api/verification
- https://www.twilio.com/docs/verify/api/verification-check

## Important security details

- Google ID tokens are checked server-side for cryptographic signature, issuer, audience, expiration, issued time and a unique sign-in nonce.
- Mobile codes are checked with Twilio Verify, not accepted directly by this website. Request and attempt limits are applied. Provider tokens never enter public JavaScript.
- Sessions use hashed random identifiers in SQLite and HttpOnly/SameSite cookies. Logout revokes the session. The local HTTP server binds only to loopback; do not expose it publicly or use it as a production authentication server.
- Signed-in libraries are isolated by verified account ID; the guest library stays separate. They persist on this computer, not a multi-device cloud database. Session revocation from Google/Twilio after sign-in is not synchronized automatically. Public user discovery and cross-provider linking are not implemented.
- If no credentials are configured, the UI shows setup required and provides guest access. This is intentional: no fabricated account, SMS or one-time code is used.
- To migrate the previous guest library, stop both servers and copy the previous project’s complete `data` folder to the new project's folder before starting it. **Keep a backup of the old folder.** Your previous reviews remain in guest mode. Signed-in accounts start with their own library.
- To deploy publicly you will need HTTPS, production session/security settings, provider approval, licensed data/artwork, a public deployment plan, and appropriate data/privacy handling.
