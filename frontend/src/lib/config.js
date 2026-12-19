/**
 * config.js — single place for all runtime constants.
 *
 * To wire up real Cognito:
 *   1. Create a Cognito User Pool in ap-south-1.
 *   2. Enable TOTP MFA (optional) or SMS MFA.
 *   3. Create an App Client with USER_PASSWORD_AUTH.
 *   4. Set VITE_COGNITO_CLIENT_ID in frontend/.env or in the CloudFront env.
 *
 * While VITE_COGNITO_CLIENT_ID is blank the app runs in "demo mode":
 *   - Login succeeds with any username/password.
 *   - API calls go out without a Bearer token (the Lambda has REQUIRE_AUTH=false).
 */

export const COGNITO_CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || "";

export const DEMO_MODE = !COGNITO_CLIENT_ID;

/** How many seconds before showing "session expiring" warning. */
export const TOKEN_REFRESH_BUFFER_SECS = 300;

export const APP_NAME = "Vidoraa";
export const APP_TAGLINE = "AI-powered video intelligence";
