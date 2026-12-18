FROM rust:1.100-alpine AS builder

RUN apk add --no-cache musl-dev gcc

WORKDIR /app

COPY Cargo.toml Cargo.lock ./

# Build the dependency graph against a stub so source-only changes reuse it.
RUN mkdir -p src \
 && echo 'fn main() {}' > src/main.rs \
 && cargo build --release --locked \
 && rm -rf src

COPY src ./src

# COPY preserves the checkout's mtimes, which can predate the stub build and
# make cargo treat the crate as fresh, shipping the stub. Touch to force the
# rebuild, then assert that a real binary came out.
RUN find src -name '*.rs' -exec touch {} + \
 && cargo build --release --locked \
 && test -s target/release/speedtest

FROM alpine:3.22

RUN addgroup -g 65532 -S speedtest \
 && adduser -u 65532 -S -G speedtest -H -s /sbin/nologin speedtest

COPY --from=builder /app/target/release/speedtest /usr/local/bin/speedtest

USER 65532:65532
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:3000/api/ping || exit 1

ENTRYPOINT ["/usr/local/bin/speedtest"]
CMD ["--listen", "0.0.0.0:3000"]
