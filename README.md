<div align="center">

# Speedtest

A self-hosted network speedtest for your homelab, built with Rust and Topcoat.

[![CI](https://github.com/mehdisadeghidev/speedtest/actions/workflows/ci.yml/badge.svg)](https://github.com/mehdisadeghidev/speedtest/actions/workflows/ci.yml)
[![Rust](https://img.shields.io/badge/Rust-1.99%2B-DEA584?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![Topcoat](https://img.shields.io/badge/UI-Topcoat%200.12-6E56CF)](https://github.com/tokio-rs/topcoat)
[![Container](https://img.shields.io/badge/GHCR-speedtest-2496ED?logo=docker&logoColor=white)](https://github.com/mehdisadeghidev/speedtest/pkgs/container/speedtest)

</div>

Speedtest measures latency, download, and upload between client devices and your
homelab server. One Rust binary serves the server-rendered UI and the measurement
API with embedded vanilla JavaScript, adaptive transfer sizing, and no disk
writes. Open the page from a phone, laptop, or TV browser and it starts testing
automatically.

<div align="center">
  <img src="docs/screenshot.png" alt="Speedtest result view with download and upload rates and ping" width="820">
</div>

## Features

- **Ping** — median round trip of 12 probes (`GET /api/ping`), with two warm-up
  requests dropped from the calculation.
- **Download** — streams incompressible random bytes generated on the fly and
  computes Mbps over the full transfer.
- **Upload** — posts random chunks that the server streams, counts, and
  discards immediately without buffering or storing the body.
- **Adaptive sizing** — each direction aims for about five seconds. The first
  request is a 512 KiB probe, then each next request scales to the measured
  speed, so slow links stay small and fast links get enough data for a stable
  result.
- **Live progress view** — shows the active phase, current throughput, a live
  D3 throughput chart with a soft gradient, and animated dots between the globe
  and laptop that reverse for uploads.
- **Stop and retry** — stopping cancels in-flight fetch/XHR transfers; `Test
  again` reruns the whole sequence.
- **Results view** — download and upload Mbps bars plus Ping in milliseconds.
- **Polished UI** — responsive layout, light/dark color schemes, and no
  frontend build step.
- **Low overhead** — one binary, streaming transfers in both directions,
  bounded memory, no sessions, and nothing written to disk.

## Run

Requires Rust 1.99 or newer (edition 2024).

```sh
cargo build --release
./target/release/speedtest --listen 0.0.0.0:3000
```

Open <http://server-ip>:3000> from a device on your network.

Without flags, the server listens on `0.0.0.0:3000`.

| Flag | Default | Description |
| --- | --- | --- |
| `-l`, `--listen ADDR` | `0.0.0.0:3000` | Address to bind. Also accepts `--listen=ADDR`. |
| `-V`, `--version` | | Print version. |
| `-h`, `--help` | | Print usage. |

Speedtest has no authentication. Keep it on your LAN or behind an
authenticated reverse proxy; anyone who can reach it can drive bandwidth
against this server.

## Docker

Images are published to
[`ghcr.io/mehdisadeghidev/speedtest`](https://github.com/mehdisadeghidev/speedtest/pkgs/container/speedtest)
by `.github/workflows/ci.yml` on pushes to `main` and `v*` tags, and on manual
dispatch.

```sh
docker run -d --name speedtest \
  -p 3000:3000 \
  ghcr.io/mehdisadeghidev/speedtest
```

The container defaults to `--listen 0.0.0.0:3000`, runs as non-root
`65532:65532`, and health-checks `GET /api/ping`. It needs no volumes or
writable directories.

### Docker Compose

```yaml
services:
  speedtest:
    image: ghcr.io/mehdisadeghidev/speedtest
    ports:
      - "3000:3000"
    restart: unless-stopped
```

### Reverse proxy

If Speedtest sits behind nginx, Caddy, Traefik, or similar, disable response
compression and buffering for the measurement paths, otherwise results reflect
the proxy instead of the link. For nginx:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_buffering off;
    proxy_request_buffering off;
    gzip off;
}
```

## Using the UI

- Opening the page starts a test automatically: Ping, then Download, then
  Upload.
- The active phase appears above a large live Mbps reading with animated
  globe-to-laptop dots. During Download the dots flow toward the laptop; during
  Upload they flow in reverse.
- The live chart draws throughput over the five-second target window using the
  phase color (blue for download, purple for upload).
- Click **Stop test** in the top-right to abort the running test; the page shows
  **Stopped** and changes the action to **Start test**.
- When the test completes, the page shows **Test Result** with Download and
  Upload bars, rates, and `Ping: X ms`.
- Click **Test again** to run another test.

## HTTP endpoints

The browser UI uses these embedded endpoints:

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | Server-rendered Speedtest page |
| `GET` | `/api/ping` | `204 No Content`, `Cache-Control: no-store` |
| `GET` | `/api/download?bytes=N` | `application/octet-stream`, exactly `N` bytes |
| `POST` | `/api/upload` | Streams and discards the request body, returns `{"bytes": N}` |
| `GET` | `/style.css`, `/app.js`, `/d3.min.js`, `/InterVariable.woff2` | Embedded client assets |

Sizes are bytes. The default download when `bytes` is omitted is 25 MiB. The
browser chooses sizes from measured throughput with no user-facing caps; the
adaptive loop stops after about five seconds. Server-side safety ceilings bound
any single request to 2 GiB download / 1 GiB upload and reject larger uploads
with `413`.

## Measurement notes

- The Topcoat `compression` feature is deliberately disabled. Download bodies
  are `application/octet-stream` with `no-store, no-transform` and random bytes,
  so proxies should not compress or deduplicate them.
- Streaming both ways keeps memory flat regardless of transfer size.
- The client starts with a 512 KiB probe, then sizes each following request to
  fill the remaining time up to the five-second target (requests are capped at
  256 MiB so even multi-gigabit links use a handful of requests).
- Upload payload generation uses one 4 MiB random seed and Blob references, so
  large chunks do not allocate or copy the full payload in the browser.

## Development

```sh
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
```

Build the container locally:

```sh
docker build -f .deploy/Dockerfile -t speedtest .
```

CI lives in `.github/workflows/ci.yml`. Pull requests and pushes run
formatting, Clippy, and tests; pushes to `main`, `v*` tags, and manual runs also
build and publish the image tagged `latest` and a short commit SHA.
