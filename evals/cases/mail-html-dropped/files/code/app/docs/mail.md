# Mail worker

A small worker on the same server receives everything sent to `<channel>@porch.example` and posts each mail to the app as JSON:

`POST /mail`

| field | |
| --- | --- |
| `id` | the mail's Message-ID. The worker retries until it gets a 2xx, so the same one can arrive twice |
| `channel` | channel id, from the address |
| `from` | address of the member who forwarded it |
| `subject` | |
| `text` | plain text part, if the mail has one |
| `html` | HTML part, if the mail has one |
| `attachments` | `[{ name, type, base64 }]` |

`samples/forwarded.json` is a real one with the names changed.
