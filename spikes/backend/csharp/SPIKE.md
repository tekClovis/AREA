# Spike — C# / .NET

- **Owner:** Célestin
- **Timebox:** 30min
- **Date:** 2026-11-26

## Where we were when time ran out
`GET /ping` → `{"status":"ok"}` on port 8080, read from the `PORT` env var, works, work with Docker.
`dotnet new web already scaffolds a minimal API with a pre-mapped route.
The whole endpoint can fit in a ~6-line `Program.cs`.


## What consumed the most minutes
Searching how to read an environment variable in C# (`Environment.GetEnvironmentVariable`)
and how to bind the server to it (`UseUrls`).
Configuring Docker

## What we would need to go further
Switch to Controller-based MVC for dynamic route mapping, then add OpenAPI generation,
a Dockerfile and integration tests.
