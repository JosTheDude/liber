# Security policy

## Reporting a vulnerability

Please **don't** open a public issue for security problems. Report them privately through GitHub: go to the repository's **Security** tab and choose **Report a vulnerability**.

Include what you found, how to reproduce it, and the impact you think it has. You'll get a reply within a week. Once a fix is out, you're welcome to be credited in the release notes.

## Scope

Things we especially want to hear about:

- Anyone other than `OWNER_EMAIL` getting into the dashboard or owner API.
- A guest reading, changing or cancelling a booking without its manage link.
- Leaking OAuth tokens, calendar contents or other guests' details.
- Getting around the double-booking guard, rate limits or Turnstile.
- Injection in emails, calendar events or ICS output.

Liber is self-hosted, so each instance's configuration (secrets, OAuth app settings, Cloudflare access) is the operator's responsibility.

## Supported versions

Only the latest commit on `main` gets security fixes.
