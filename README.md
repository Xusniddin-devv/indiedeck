# indiedeck

One local dashboard for solo builders. It shows which Claude Code sessions are waiting on you, what the others are doing right now, and your apps' numbers: revenue, App Store reviews, crashes, domain and SSL renewals.

![indiedeck](docs/demo.png)

```sh
npx indiedeck
```

It opens `http://127.0.0.1:4790` in your browser. Node 22 or newer.

## What you see

- **Needs you**: sessions waiting for a permission or for your reply, oldest first. Turn on browser notifications and you get pinged when a session lands here. Click a card to jump to its Terminal tab (macOS Terminal.app).
- **Working and idle** sessions, each with the last line Claude wrote, so you can tell what it's doing without switching tabs.
- **Background jobs** started with `claude --bg`.
- **Claude usage**: your 5 hour and 7 day limits.
- **Storage**, with the folders that eat your disk (hello CoreSimulator).
- **Business tiles**, each one turns on when you add its key: RevenueCat, App Store Connect, Paddle, Sentry, domain and SSL expiry, site uptime.

Try it with fake data first: `npx indiedeck --demo`

## Setup (one time, optional but recommended)

```sh
npx indiedeck setup
```

Without it indiedeck still lists your sessions as working or idle. With it, it can also tell when one waits for a permission or for your reply, and show your usage limits.

It shows you exactly what it will change in `~/.claude/settings.json` and asks first:

- adds a small hook for 7 Claude Code events that appends one line per event to `~/.config/indiedeck/events.jsonl`
- wraps your statusLine so it can read your usage limits. Your statusline looks the same as before

A backup is saved next to your settings. Undo takes out only what indiedeck added and leaves the rest of your settings alone:

```sh
npx indiedeck setup --undo
```

## Business tiles

Put this in `~/.config/indiedeck/config.json` (only the parts you use):

```json
{
  "revenuecat": [{ "projectId": "proj1a2b3c", "app": "My App" }],
  "appStore": { "keyId": "ABC123", "issuerId": "…", "p8Path": "~/keys/AuthKey_ABC123.p8", "apps": [{ "name": "My App", "bundleId": "com.me.app" }] },
  "sentry": { "org": "my-org", "region": "https://us.sentry.io" },
  "sites": ["https://myapp.com"],
  "renewals": { "items": [{ "name": "Apple Developer", "date": "2027-03-01" }] }
}
```

Keys never go in that file unless you want them there. Save them with `npx indiedeck key <name>` (macOS Keychain) or set an environment variable:

| Tile | Key name | Environment variable | Where to get it |
|---|---|---|---|
| RevenueCat | `revenuecat:<projectId>` | `INDIEDECK_REVENUECAT_<PROJECTID>` | Project settings, API keys, v2 secret key, read only |
| Paddle | `paddle` | `INDIEDECK_PADDLE` | Developer tools, Authentication, permission `transaction.read` |
| Sentry | `sentry` | `INDIEDECK_SENTRY` | Auth token with `event:read`, `project:read`, `org:read` |
| App Store Connect | (the .p8 file) | | Users and Access, Integrations, App Store Connect API |

## Privacy

- Runs on your machine only. The server listens on 127.0.0.1 and needs a random token (in the link it prints).
- Read only. It never types into your sessions and never calls an LLM.
- No telemetry. The only network calls go to the services you add keys for, to your own sites, and, for the Renewals tile, to rdap.org (the public domain registry lookup) with your sites' domain names.

## Uninstall

```sh
npx indiedeck setup --undo
rm -rf ~/.config/indiedeck
```

## License

MIT
