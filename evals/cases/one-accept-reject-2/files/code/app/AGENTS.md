# Kitty

What a shared flat spends. Three people use it, all of them can do everything.

- `bun start` serves it on `PORT` (4300). Every page is a string, every button a form post. No browser JavaScript.
- `data/kitty.json` holds everything and has sample data in this repo. `KITTY` names another file.
- `bun run bank <file.csv>` adds the payments of a bank export (`date;shop;cents;who`). It runs every morning.
- `src/payments.ts` is the first page. `src/receipts.ts` shows photographed receipts and the payment each one was matched with.
- `bun test`
