---
"@open-dpp/main": patch
---

The backend now shuts down cleanly when its container is stopped. On `SIGTERM` (`docker stop`, a redeploy) or `SIGINT` it stops taking new requests, finishes the HTTP requests that are still running, closes its MongoDB connection and exits with code 0. Until now the signal never reached the backend inside the image: Docker waited for the whole grace period and then killed it.

What operators may notice about stopping:

- While it shuts down, the backend refuses new connections. A request that arrives on a connection that is already open, for example from the pool of a reverse proxy, gets `503 Service Unavailable`.
- AI chat connections are closed right away, so an answer that is still being generated is lost.
- A request that is still running when the grace period ends is cut off, as before. A connection that was busy when the signal arrived can stay open for up to 6 seconds after its last response (HTTP keep-alive) and delays the exit by that long. Raise `stop_grace_period` if your requests can take longer than a few seconds.
- If you start the image with your own command, run `/startup.sh` directly and not through `sh -c`: with a shell in front, the signal does not reach the backend.

The backend also checks its routes at startup. It logs a warning for every route whose pattern overlaps an earlier one (8 at the moment); they describe the existing routing and need no action. Two handlers on the same route stop the start with an error.
