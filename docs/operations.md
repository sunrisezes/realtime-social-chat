# Operations

## Health probes

- Liveness: `GET /health/live` returns 200 while the process can respond.
- Readiness: `GET /health/ready` returns 200 only when both MongoDB and Redis are connected; otherwise 503 with explicit dependency states.

## Logging and shutdown

Pino writes structured logs and the HTTP logger redacts authorization/cookie headers. Do not log message contents, passwords, session secrets, or provider credentials. SIGINT/SIGTERM initiate HTTP server closure and dependency cleanup.

## Alerts and recovery to configure

Monitor API availability, readiness failures, MongoDB/Redis connectivity, latency, error rates, process restarts, storage, and queue backlog once queues are introduced. Configure backups and periodically perform a restore test. Establish on-call ownership, incident response, and credential rotation before public launch.

No background workers, queues, dashboards, backups, or alerting integrations exist in this initial phase.
