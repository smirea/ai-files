# trips

A private app for a few friends who travel together. Both apps talk to the same server.

- `apps/web`: the website. Plain strings, no framework. `bun run web` writes `dist/web/<page>.html`.
- `apps/phone`: the iPhone and Android app. Screens are view trees made with `src/ui.ts`, which the native shell draws. `bun run phone` draws every state in `src/preview.ts` to `dist/phone/<state>.html`, so you can see a screen without a device.
- `assets`: the picture and the sample trips both apps use.
