# openFDA fixture

`openfda-enforcement-sample.json` is a real, unmodified response from the
openFDA drug enforcement endpoint:

https://api.fda.gov/drug/enforcement.json

The exact query URL was not stored in the response. The fixture meta shows
`skip: 0` and `limit: 5`, which is consistent with a request using `limit=5`.
No fetch date is recorded.

The fixture is excluded from Prettier so the real response bytes stay unchanged.
