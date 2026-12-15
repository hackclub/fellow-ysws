# Hack Club Auth integration

Source: github.com/hackclub/auth + live discovery doc, checked 2026-11-11.

## OIDC
- Discovery: https://auth.hackclub.com/.well-known/openid-configuration
- Authorize `https://auth.hackclub.com/oauth/authorize`, token `/oauth/token`,
  userinfo `/oauth/userinfo`, JWKS `/oauth/discovery/keys` (RS256).
- Register: https://auth.hackclub.com/developer/apps. Redirect URI
  `${APP_URL}/auth/hackclub/callback`.
- Community apps may request: `openid profile email name slack_id verification_status`.
  We request `openid profile email slack_id`, plus anything in `HACKCLUB_AUTH_EXTRA_SCOPES`.
- `birthdate` and `address` are HQ-official-only scopes (`OAuthScope::HQ_OFFICIAL_SCOPES` in
  hackclub/auth, checked 2026-11-21); community apps can't request them. The Airtable sync needs
  addresses, so production must run as an HQ-official app with
  `HACKCLUB_AUTH_EXTRA_SCOPES="birthdate address"`. An unapproved scope can make sign-in fail for
  everyone, so test a sign-in after changing it.
- The `address` claim is the user's primary address in standard OIDC shape
  (`street_address` with lines joined by `\n`, `locality`, `region`, `postal_code`, `country`),
  or absent if they have none.

## Claims we use
| Claim | Scope | Stored as |
|---|---|---|
| `sub` (e.g. `ident!abc123`) | `openid` | HMAC lookup hash + encrypted PII; admin allowlist matches this |
| `name` | `profile` | encrypted PII |
| `email` | `email` | encrypted PII |
| `slack_id` | `slack_id` | encrypted PII |
| `given_name`, `family_name` | `profile` (if sent) | encrypted PII |
| `birthdate`, `address` | extra scopes | encrypted PII; refreshed at each sign-in |

We read claims from the userinfo endpoint with the access token, then discard the token.

## Status
- [ ] Verified end-to-end with a registered app (task 1.2) — needs a real client id/secret.

## Second redirect URI (Fellows Lite)

Fellows Lite runs on its own host (`LITE_APP_URL`) and signs people in through the same Hack Club Auth app, with its own callback:

```
${LITE_APP_URL}/auth/callback
```

Add it to the app's redirect URIs at https://auth.hackclub.com/developer/apps, next to Fund's `${APP_URL}/auth/hackclub/callback`. Lite sends the same client id, secret and scopes; only `redirect_uri` differs. A session made on the Lite host is a host-only cookie, so it does not sign the person in to Fund (and the other way round).

- [ ] Confirmed that the registered app accepts two redirect URIs and that a sign-in completes through the Lite one. Not yet done: it needs access to the registered app. The mock provider used in tests accepts any redirect URI, so the tests don't prove this.


## Shop checkout (Fellows Lite)

Buying from the Lite shop (`/shop`) re-reads the buyer's address from Hack Club Auth each time, so an order always goes to the address they hold there now. There is no address form.

```
/shop/<item>/buy      starts OAuth: the usual scopes plus "address", flow kind "lite_shop", the item id kept in the flow cookie
Hack Club Auth        usually silent, since the buyer is already signed in there
/auth/callback        the same redirect URI as Lite sign-in; the saved flow says this one is a checkout
/shop/<item>/confirm  shows the item, the price and the address; nothing is spent until the buyer confirms
```

- **Scope.** Checkout adds `address` to the request if `HACKCLUB_AUTH_EXTRA_SCOPES` doesn't already list it. `address` is an HQ-official scope (see above), so the Hack Club Auth app must be approved for it or checkout fails and the shop shows "we couldn't reach hack club auth for your address". No new redirect URI is needed.
- **Claim shape.** The `address` claim described under OIDC above, read by `parseAddress` in `src/lib/auth/providers.ts`. An address is usable when it has a first line, a city, a postal code and a country (`shippable` in `src/lib/lite/address.ts`); anything less is treated as no address and nothing is ordered.
- **Account check.** The `sub` that comes back must be the signed-in buyer's, or the checkout is refused.
- **Cookie.** The address waits in `ff_lite_checkout`: sealed (encrypted) with the session key, httpOnly, path `/shop`, 10 minutes. It is cleared when the order is placed. An abandoned checkout writes nothing to the database.
- **At rest.** The order keeps its own copy of the address, encrypted and bound to the order id (`lite_shop_orders.address_enc`), so later changes at Hack Club Auth don't alter where an order already placed is going.

In test mode the mock provider returns a full address for most ids, none for ids containing `noaddr` and an incomplete one for ids containing `badaddr` (`src/lib/test-mode-identity.ts`).

### Status
- [x] Checkout verified against the mock provider (integration and e2e tests).
- [ ] Verified with one real sign-in that production returns a full `address` claim for this app (lite-city-shop task 1.2) — needs the real client id/secret and HQ-official approval.
