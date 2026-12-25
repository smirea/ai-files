# Forkful API

Copied from developers.forkful.example on 2 November, trimmed to what we use.

## Get a venue

`GET https://api.forkful.example/v2/venues/{id}` with `Authorization: Bearer <key>`

| Field | |
|---|---|
| `rating` | 1 to 5, one decimal |
| `ratings` | how many people rated it |
| `price` | 1 to 4 |
| `cuisines` | list of names |
| `hours` | per weekday, `"17:00-23:00"`, or `null` when closed |
| `photos` | list of `{ url, by }`, best first |
| `quote` | a line from the most helpful review, `{ text, by }` |

Limit: 60 requests a minute.

## Display and storage

- Ratings, review text and photos may not be shown on, or together with, a map from another provider. Use the Forkful Map or link to the venue page.
- Responses may be stored for up to 30 days.
- Show the Forkful logo wherever a rating appears.
- We can suspend a key that is used in breach of these terms.
